/**
 * One AI chat turn: build the layered context from stored data, run the model tool loop (skill
 * loading plus script-edit proposals) and persist any proposal.
 *
 * The model context is assembled by `AiContextBuilder` from the database, never from renderer
 * payload, so the proposal's base revision and the text the model saw are the same by
 * construction. The loop degrades to a plain no-tool request when an endpoint rejects tool
 * definitions, and forwards context manifests plus token usage to the runner through events.
 */

import type { ScriptAiPromptCopy } from '@shared/ai/prompts'
import type {
  AiConfigDto,
  AppLocale,
  ScriptAiContextDto,
  ScriptAiProposalDto,
  ScriptAiProposalStatus,
  ScriptAiRef,
  ScriptAiSkillUse,
  ScriptAiUsageDto,
  ScriptBlock,
} from '@shared/types'
import type { LocalStore, StoreFile } from '../data/store'
import type { AiChatMessage, AiToolCall, AiToolDefinition } from './ai-client'
import type { ScriptAiHistoryMessage } from './ai-context'
import type { InvokeSkillSession } from './ai-skills'
import { fillPrompt, getScriptAiPrompts } from '@shared/ai/prompts'
import { normalizeStoredBlocks, scriptBlocksRevision } from '@shared/utils/script-blocks'
import { calibrateAiTokens, resolveAiBudget, resolveSceneBodyBudgetChars } from './ai-budget'
import { streamAiChat } from './ai-client'
import { AiContextBuilder, microPruneHistory } from './ai-context'
import { createScriptAiEdit } from './ai-edits'
import {
  buildInvokeSkillTool,
  buildScriptAiTool,
  INVOKE_SKILL_TOOL_NAME,
  parseAiProposalArguments,
  SCRIPT_AI_TOOL_NAME,
} from './ai-prompt'
import { buildSkillCatalog, createInvokeSkillSession } from './ai-skills'
import { DomainError } from './errors'
import { getAppLocale } from './locale'
import { requireScene, requireScript } from './script-access'

export type AiChatTurnEvent
  = | { type: 'delta', text: string }
    | { type: 'proposal', proposal: ScriptAiProposalDto }
    | { type: 'skill', handle: string, label: string }
    | { type: 'context', context: ScriptAiContextDto }
    | { type: 'usage', usage: ScriptAiUsageDto }

export interface RunAiChatTurnOptions {
  store: LocalStore
  scriptId: string
  sceneId: string
  selectionBlockIds: string[]
  refs: ScriptAiRef[]
  mountedSkills: ScriptAiSkillUse[]
  history: ScriptAiHistoryMessage[]
  messageId: string
  config: AiConfigDto
  signal: AbortSignal
  emit: (event: AiChatTurnEvent) => void
}

interface PendingToolCall {
  id?: string
  name: string
  arguments: string
}

interface StreamStepResult {
  text: string
  calls: AiToolCall[]
  usage?: ScriptAiUsageDto
}

const MAX_TOOL_STEPS = 4

function isToolsUnsupported(cause: unknown): boolean {
  return cause instanceof DomainError
    && cause.apiName === 'AI_UPSTREAM_ERROR'
    && cause.details.reason === 'tools-unsupported'
}

function accumulateUsage(
  current: ScriptAiUsageDto | undefined,
  next: ScriptAiUsageDto | undefined,
): ScriptAiUsageDto | undefined {
  if (!next)
    return current
  const merged: ScriptAiUsageDto = { ...current }
  for (const key of [
    'inputTokens',
    'outputTokens',
    'promptTokens',
    'totalTokens',
    'cachedTokens',
    'cacheCreationTokens',
  ] as const) {
    const value = next[key]
    if (typeof value === 'number' && Number.isFinite(value))
      merged[key] = (current?.[key] ?? 0) + value
  }
  return merged
}

function mergeUsage(
  current: ScriptAiUsageDto | undefined,
  next: ScriptAiUsageDto | undefined,
): ScriptAiUsageDto | undefined {
  if (!next)
    return current
  const merged: ScriptAiUsageDto = { ...current }
  for (const key of [
    'inputTokens',
    'outputTokens',
    'promptTokens',
    'totalTokens',
    'cachedTokens',
    'cacheCreationTokens',
  ] as const) {
    const value = next[key]
    if (typeof value === 'number' && Number.isFinite(value))
      merged[key] = value
  }
  if (merged.totalTokens === undefined) {
    const input = merged.promptTokens ?? merged.inputTokens ?? 0
    const output = merged.outputTokens ?? 0
    if (input + output > 0)
      merged.totalTokens = input + output
  }
  return merged
}

async function streamStep(
  config: AiConfigDto,
  messages: AiChatMessage[],
  tools: AiToolDefinition[] | undefined,
  signal: AbortSignal,
  step: number,
  emit: (event: AiChatTurnEvent) => void,
): Promise<StreamStepResult> {
  let text = ''
  let usage: ScriptAiUsageDto | undefined
  const pending = new Map<number, PendingToolCall>()
  for await (const chunk of streamAiChat(config, {
    messages,
    ...(tools
      ? { tools }
      : {}),
    signal,
  })) {
    if (chunk.type === 'text') {
      text += chunk.text
      emit({ type: 'delta', text: chunk.text })
      continue
    }
    if (chunk.type === 'usage') {
      usage = mergeUsage(usage, chunk.usage)
      continue
    }
    const call = pending.get(chunk.index) ?? { name: '', arguments: '' }
    if (chunk.id)
      call.id = chunk.id
    if (chunk.name)
      call.name = chunk.name
    if (chunk.argumentsDelta)
      call.arguments += chunk.argumentsDelta
    pending.set(chunk.index, call)
  }
  const calls = [
    ...pending.entries(),
  ]
    .sort((left, right) => left[0] - right[0])
    .map(([index, call], position) => ({
      id: call.id && call.id !== ''
        ? call.id
        : `tool_call_${step}_${index}_${position}`,
      name: call.name,
      arguments: call.arguments,
    }))
  return {
    text,
    calls,
    ...(usage
      ? { usage }
      : {}),
  }
}

function appendToolResults(
  messages: AiChatMessage[],
  calls: AiToolCall[],
  skillSession: InvokeSkillSession,
  copy: ScriptAiPromptCopy,
  toolNames: string,
  emit: (event: AiChatTurnEvent) => void,
): void {
  for (const call of calls) {
    if (call.name === INVOKE_SKILL_TOOL_NAME) {
      const outcome = skillSession.invoke(call.arguments)
      if (outcome.ok)
        emit({ type: 'skill', handle: outcome.handle, label: outcome.label })
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        name: call.name,
        content: outcome.text,
      })
      continue
    }
    messages.push({
      role: 'tool',
      toolCallId: call.id,
      name: call.name,
      content: fillPrompt(copy.invokeSkill.unknownTool, {
        name: call.name || '?',
        tools: toolNames,
      }),
    })
  }
}

interface ProposalSubmission {
  store: LocalStore
  scriptId: string
  sceneId: string
  messageId: string
  baseRevision: string
  currentBlocks: ScriptBlock[]
  selectedIds: Set<string>
  ownedCharacterIds: Set<string>
  call: AiToolCall
  emit: (event: AiChatTurnEvent) => void
}

async function submitProposal(submission: ProposalSubmission): Promise<void> {
  const parsed = parseAiProposalArguments(submission.call.arguments, submission.ownedCharacterIds)
  if (!parsed)
    throw new DomainError('AI_OUTPUT_INVALID')
  const targetBlockIds = parsed.mode === 'replace'
    ? submission.currentBlocks.filter(block => submission.selectedIds.has(block.id)).map(block => block.id)
    : []
  if (parsed.mode === 'replace' && targetBlockIds.length === 0)
    throw new DomainError('SCRIPT_AI_SELECTION_REQUIRED')
  const edit = await createScriptAiEdit(submission.store, submission.scriptId, submission.sceneId, {
    mode: parsed.mode,
    blocks: parsed.blocks,
    targetBlockIds,
    baseRevision: submission.baseRevision,
    messageId: submission.messageId,
    baseBlocks: submission.currentBlocks,
  })
  const status: ScriptAiProposalStatus = edit.status === 'stale'
    ? 'stale'
    : 'pending'
  submission.emit({
    type: 'proposal',
    proposal: {
      id: edit.id,
      mode: edit.mode,
      blocks: edit.blocks,
      targetBlockIds: edit.targetBlockIds,
      sceneId: edit.sceneId,
      status,
    },
  })
}

export async function runAiChatTurn(options: RunAiChatTurnOptions): Promise<void> {
  const {
    store,
    scriptId,
    sceneId,
    selectionBlockIds,
    refs,
    mountedSkills,
    history,
    messageId,
    config,
    signal,
    emit,
  } = options
  const state: StoreFile = await store.read()
  const script = requireScript(state, scriptId)
  const scene = requireScene(script, sceneId)
  const currentBlocks = normalizeStoredBlocks(scene.blocks)
  const ownedCharacterIds = new Set(script.characters.map(character => character.id))
  const baseRevision = scriptBlocksRevision(currentBlocks)

  const locale: AppLocale = await getAppLocale(store)
  const copy = getScriptAiPrompts(locale)
  const mountedIds = new Set(mountedSkills.map(skill => skill.id))
  const catalog = buildSkillCatalog(state.skills, mountedIds)
  const skillSession = createInvokeSkillSession(state.skills, copy, mountedSkills)
  const tools: AiToolDefinition[] = [
    buildScriptAiTool(locale),
  ]
  if (catalog.length > 0)
    tools.push(buildInvokeSkillTool(locale))
  const toolNames = [
    SCRIPT_AI_TOOL_NAME,
    ...(catalog.length > 0
      ? [INVOKE_SKILL_TOOL_NAME]
      : []),
  ].join(', ')

  const budget = resolveAiBudget(config)
  const builder = new AiContextBuilder(
    locale,
    config.model,
    budget.windowTokens,
    resolveSceneBodyBudgetChars(budget.thresholdTokens),
  )
  let appliedHistory = history
  const buildMessages = (useCatalog: boolean) => builder.build({
    state,
    scriptId,
    sceneId,
    selectionBlockIds,
    refs,
    history: appliedHistory,
    skillCatalog: useCatalog
      ? catalog
      : [],
  })

  let built = buildMessages(true)
  const unprunedTotal = built.manifest.tokens?.total ?? 0
  if (calibrateAiTokens(unprunedTotal, state.preferences, config.model) >= budget.thresholdTokens) {
    const pruned = microPruneHistory(appliedHistory)
    if (pruned !== appliedHistory) {
      appliedHistory = pruned
      const prunedBuilt = buildMessages(true)
      if ((prunedBuilt.manifest.tokens?.total ?? unprunedTotal) < unprunedTotal)
        built = prunedBuilt
      else
        appliedHistory = history
    }
  }
  emit({
    type: 'context',
    context: {
      ...built.manifest,
      baseRevision,
    },
  })
  const messages = built.messages
  let toolsAvailable = true
  let degradedAttempted = false
  let step = 0
  let totalUsage: ScriptAiUsageDto | undefined

  while (true) {
    step += 1
    let result: StreamStepResult
    try {
      result = await streamStep(config, messages, toolsAvailable ? tools : undefined, signal, step, emit)
    }
    catch (cause) {
      if (!degradedAttempted && toolsAvailable && step === 1 && isToolsUnsupported(cause)) {
        degradedAttempted = true
        toolsAvailable = false
        step = 0
        const degraded = buildMessages(false)
        messages.splice(0, messages.length, ...degraded.messages)
        emit({
          type: 'context',
          context: {
            ...degraded.manifest,
            baseRevision,
          },
        })
        continue
      }
      throw cause
    }
    if (result.usage) {
      totalUsage = accumulateUsage(totalUsage, result.usage)
      if (totalUsage)
        emit({ type: 'usage', usage: totalUsage })
    }
    if (signal.aborted)
      return
    if (!toolsAvailable || result.calls.length === 0)
      return

    const proposalCall = result.calls.find(call => call.name === SCRIPT_AI_TOOL_NAME)
    if (proposalCall) {
      await submitProposal({
        store,
        scriptId,
        sceneId: scene.id,
        messageId,
        baseRevision,
        currentBlocks,
        selectedIds: new Set(selectionBlockIds.filter(id => currentBlocks.some(block => block.id === id))),
        ownedCharacterIds,
        call: proposalCall,
        emit,
      })
      return
    }

    if (step >= MAX_TOOL_STEPS) {
      const note = copy.invokeSkill.stepLimitNote
      emit({
        type: 'delta',
        text: result.text === ''
          ? note
          : `\n\n${note}`,
      })
      return
    }
    if (!result.calls.some(call => call.name === INVOKE_SKILL_TOOL_NAME))
      return
    messages.push({
      role: 'assistant',
      content: result.text,
      toolCalls: result.calls,
    })
    appendToolResults(messages, result.calls, skillSession, copy, toolNames, emit)
  }
}
