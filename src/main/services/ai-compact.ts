/**
 * Context compaction: L2 summary checkpoints (incremental), budget-driven transcript
 * degradation, and model digests for overlong scenes.
 *
 * A checkpoint summarizes everything before the kept recent range while original messages stay in
 * the database for review. The next compaction feeds the previous summary plus only the messages
 * after its checkpoint, so repeated compaction never re-summarizes the whole conversation. Any
 * failure leaves existing history and checkpoints untouched.
 */

import type {
  AiConfigDto,
  AppLocale,
  ScriptAiCompactionDto,
  ScriptAiMessageDto,
  ScriptAiProposalStatus,
  ScriptBlock,
} from '@shared/types'
import type { LocalStore, StoreFile } from '../data/store'
import type { AiSessionStore } from './ai-session'
import { fillPrompt, getScriptAiPrompts } from '@shared/ai/prompts'
import { estimateAiTokens, truncateToTokenBudget } from '@shared/ai/tokens'
import { nowIso } from '@shared/utils/date'
import { normalizeStoredBlocks, scriptBlocksRevision } from '@shared/utils/script-blocks'
import { uuid7 } from '@shared/utils/uuid7'
import { resolveAiBudget, resolveSceneBodyBudgetChars } from './ai-budget'
import { streamAiChat } from './ai-client'
import { parseJsonObject } from './ai-json'
import { fenceSafe, oneLine, renderSceneBody, SCENE_DIGEST_PREFERENCE_PREFIX } from './ai-prompt'
import { DomainError } from './errors'

type ScriptAiPromptCopy = ReturnType<typeof getScriptAiPrompts>

const SUMMARY_MAX_OUTPUT_TOKENS = 2048
const SCENE_DIGEST_MAX_OUTPUT_TOKENS = 1024
const SCENE_DIGEST_MAX_CHARS = 8000
const TRANSCRIPT_CLIP_ASSISTANT = 400
const TRANSCRIPT_CLIP_USER = 800

export interface RunCompactionOptions {
  sessions: AiSessionStore
  conversationId: string
  config: AiConfigDto
  locale: AppLocale
  instructions?: string
  /** Only messages before this id are eligible (used while a turn is in flight). */
  beforeMessageId?: string
  /** Manual `/compact` folds pending turns even when they are below keepTokens. */
  force?: boolean
  signal?: AbortSignal
}

export interface RunCompactionOutcome {
  compaction: ScriptAiCompactionDto | null
  tokensBefore: number
  tokensAfter: number
}

export interface SceneDigestOptions {
  store: LocalStore
  state: StoreFile
  scriptId: string
  sceneId: string
  config: AiConfigDto
  locale: AppLocale
  signal?: AbortSignal
}

function proposalStatusLabel(status: ScriptAiProposalStatus, copy: ScriptAiPromptCopy): string {
  switch (status) {
    case 'applied':
      return copy.history.statusApplied
    case 'undone':
      return copy.history.statusUndone
    case 'dismissed':
      return copy.history.statusDismissed
    case 'stale':
      return copy.history.statusStale
    default:
      return copy.history.statusPending
  }
}

function clipText(text: string, limit: number | null): string {
  if (limit === null || text.length <= limit)
    return text
  if (limit <= 0)
    return ''
  return `${text.slice(0, limit)}…`
}

interface TranscriptOptions {
  skillMode: 'full' | 'handles' | 'strip'
  assistantLimit: number | null
  userLimit: number | null
  userOnly?: boolean
}

const FULL_TRANSCRIPT: TranscriptOptions = {
  skillMode: 'full',
  assistantLimit: null,
  userLimit: null,
}

const DEGRADED_TRANSCRIPT: TranscriptOptions = {
  skillMode: 'strip',
  assistantLimit: 0,
  userLimit: TRANSCRIPT_CLIP_USER,
  userOnly: true,
}

function renderMessageBlock(
  message: ScriptAiMessageDto,
  copy: ScriptAiPromptCopy,
  options: TranscriptOptions,
): string {
  if (message.role === 'user') {
    const parts: string[] = [copy.compaction.userLabel]
    const text = clipText(message.content.trim(), options.userLimit)
    if (text !== '')
      parts.push(text)
    const skills = message.skills ?? []
    if (options.skillMode === 'full') {
      for (const skill of skills) {
        const body = skill.expanded.trim()
        if (body !== '')
          parts.push(`[/${skill.handle || skill.label}]\n${fenceSafe(body)}`)
      }
    }
    else if (options.skillMode === 'handles' && skills.length > 0) {
      parts.push(skills.map(skill => `/${skill.handle || skill.label}`).join(' '))
    }
    return parts.join('\n')
  }

  const parts: string[] = [copy.compaction.assistantLabel]
  const content = clipText(message.content.trim(), options.assistantLimit)
  if (content !== '')
    parts.push(content)
  const proposal = message.proposal
  if (proposal) {
    parts.push(fillPrompt(copy.history.proposalNote, {
      mode: proposal.mode === 'append'
        ? copy.history.modeAppend
        : copy.history.modeReplace,
      count: proposal.blocks.length,
      status: proposalStatusLabel(proposal.status, copy),
    }))
  }
  return parts.join('\n')
}

function messageRawTokens(message: ScriptAiMessageDto, copy: ScriptAiPromptCopy): number {
  return estimateAiTokens(renderMessageBlock(message, copy, FULL_TRANSCRIPT))
}

/**
 * Picks the last message to fold into the summary: everything older than the kept suffix is
 * summarized. The kept suffix always holds the latest complete turn(s) and roughly keepTokens.
 */
function chooseThroughIndex(
  scope: ScriptAiMessageDto[],
  startIndex: number,
  keepTokens: number,
  minKeepTurns: number,
  tokenOf: (message: ScriptAiMessageDto) => number,
): number {
  let totalTokens = 0
  let userTurns = 0
  for (let index = scope.length - 1; index >= startIndex; index -= 1) {
    const message = scope[index]
    if (!message)
      continue
    totalTokens += tokenOf(message)
    if (message.role !== 'user')
      continue
    userTurns += 1
    if (totalTokens >= keepTokens && userTurns >= minKeepTurns) {
      return index - 1 >= startIndex
        ? index - 1
        : -1
    }
  }
  return -1
}

function renderTranscript(
  messages: ScriptAiMessageDto[],
  copy: ScriptAiPromptCopy,
  options: TranscriptOptions,
): string[] {
  if (options.userOnly === true) {
    return messages
      .filter(message => message.role === 'user')
      .map(message => renderMessageBlock(message, copy, options))
  }
  return messages.map(message => renderMessageBlock(message, copy, options))
}

function buildSummaryUserMessage(
  copy: ScriptAiPromptCopy,
  previousSummary: string,
  transcript: string,
  instructions: string,
): string {
  const parts: string[] = []
  if (previousSummary !== '') {
    parts.push(`${copy.compaction.previousHeader}\n${fenceSafe(previousSummary)}`)
  }
  if (transcript !== '') {
    parts.push(`${copy.compaction.transcriptHeader}\n${transcript}`)
  }
  if (instructions !== '') {
    parts.push(`${copy.compaction.instructionsHeader}\n${instructions}`)
  }
  return parts.join('\n\n')
}

function chooseDegradedTranscript(
  messages: ScriptAiMessageDto[],
  copy: ScriptAiPromptCopy,
  previousSummary: string,
  instructions: string,
  availableTokens: number,
): string {
  const systemTokens = estimateAiTokens(copy.compaction.system)
  const overhead = estimateAiTokens(previousSummary) + estimateAiTokens(instructions) + 160 + systemTokens
  const transcriptBudget = Math.max(600, availableTokens - overhead)
  const levels: TranscriptOptions[] = [
    FULL_TRANSCRIPT,
    { skillMode: 'handles', assistantLimit: null, userLimit: null },
    { skillMode: 'handles', assistantLimit: TRANSCRIPT_CLIP_ASSISTANT, userLimit: null },
    DEGRADED_TRANSCRIPT,
  ]
  for (const options of levels) {
    const blocks = renderTranscript(messages, copy, options)
    const text = blocks.join('\n\n')
    if (estimateAiTokens(text) <= transcriptBudget) {
      return options.userOnly === true
        ? `${copy.compaction.degradedNote}\n${text}`
        : text
    }
  }
  const blocks = renderTranscript(messages, copy, DEGRADED_TRANSCRIPT)
  let dropped = false
  while (blocks.length > 1) {
    blocks.shift()
    dropped = true
    const text = blocks.join('\n\n')
    if (estimateAiTokens(text) <= transcriptBudget)
      break
  }
  const text = blocks.join('\n\n')
  return dropped
    ? `${copy.compaction.degradedNote}\n${text}`
    : text
}

async function requestSummary(
  config: AiConfigDto,
  system: string,
  user: string,
  signal?: AbortSignal,
): Promise<string> {
  const budget = resolveAiBudget(config)
  const messages = [
    { role: 'system' as const, content: system },
    { role: 'user' as const, content: user },
  ]
  let text = ''
  for await (const chunk of streamAiChat(config, {
    messages,
    signal: signal ?? new AbortController().signal,
    maxOutputTokens: Math.min(budget.maxOutputTokens, SUMMARY_MAX_OUTPUT_TOKENS),
  })) {
    if (chunk.type === 'text')
      text += chunk.text
  }
  const trimmed = text.trim()
  if (trimmed === '')
    throw new DomainError('AI_COMPACTION_FAILED')
  return trimmed
}

function emptyOutcome(): RunCompactionOutcome {
  return { compaction: null, tokensBefore: 0, tokensAfter: 0 }
}

/**
 * Summarizes the eligible earlier messages into a new incremental checkpoint.
 *
 * Returns `compaction: null` when there is nothing older than the kept range to summarize; the
 * caller then leaves the conversation untouched. Throws `AI_COMPACTION_FAILED` on model failure.
 */
export async function runCompaction(options: RunCompactionOptions): Promise<RunCompactionOutcome> {
  const { sessions, conversationId, config, locale } = options
  const copy = getScriptAiPrompts(locale)
  const instructions = (options.instructions ?? '').trim()
  const budget = resolveAiBudget(config)

  const allMessages = sessions.listMessages(conversationId)
  const compactions = sessions.listCompactions(conversationId)
  let scope = allMessages.filter(message => message.status !== 'queued' && message.status !== 'streaming')
  if (options.beforeMessageId) {
    const cutIndex = allMessages.findIndex(message => message.id === options.beforeMessageId)
    if (cutIndex <= 0)
      return emptyOutcome()
    const allowed = new Set(allMessages.slice(0, cutIndex).map(message => message.id))
    scope = scope.filter(message => allowed.has(message.id))
  }
  if (scope.length < 2)
    return emptyOutcome()

  const previous = compactions.at(-1) ?? null
  let startIndex = 0
  if (previous) {
    const found = scope.findIndex(message => message.id === previous.throughMessageId)
    if (found >= 0)
      startIndex = found + 1
  }
  const pending = scope.slice(startIndex)
  if (pending.length === 0 && (!previous || instructions === ''))
    return emptyOutcome()

  const tokenCache = new Map<string, number>()
  const tokenOf = (message: ScriptAiMessageDto): number => {
    const cached = tokenCache.get(message.id)
    if (cached !== undefined)
      return cached
    const tokens = messageRawTokens(message, copy)
    tokenCache.set(message.id, tokens)
    return tokens
  }

  const totalUserTurns = scope.filter(message => message.role === 'user').length
  const minKeepTurns = totalUserTurns <= 2
    ? 1
    : 2
  let throughIndex = chooseThroughIndex(scope, startIndex, budget.keepTokens, minKeepTurns, tokenOf)
  if (throughIndex < startIndex && options.force)
    throughIndex = chooseThroughIndex(scope, startIndex, 0, 1, tokenOf)

  let effectiveThroughIndex = throughIndex
  let summarized: ScriptAiMessageDto[]
  if (throughIndex >= startIndex) {
    summarized = scope.slice(startIndex, throughIndex + 1)
  }
  else if (previous && instructions !== '') {
    const previousIndex = scope.findIndex(message => message.id === previous.throughMessageId)
    if (previousIndex < 0)
      return emptyOutcome()
    effectiveThroughIndex = previousIndex
    summarized = []
  }
  else {
    return emptyOutcome()
  }

  const throughMessage = scope[effectiveThroughIndex]
  if (!throughMessage)
    return emptyOutcome()

  const previousSummary = previous?.summary.trim() ?? ''
  const previousTokens = previousSummary === ''
    ? 0
    : estimateAiTokens(previousSummary)
  const pendingTokens = pending.reduce((total, message) => total + tokenOf(message), 0)
  const tokensBefore = previousTokens + pendingTokens
  const keptAfter = scope.slice(effectiveThroughIndex + 1)
  const keptTokens = keptAfter.reduce((total, message) => total + tokenOf(message), 0)

  const availableTokens = Math.max(
    1000,
    budget.windowTokens - budget.reservedTokens - SUMMARY_MAX_OUTPUT_TOKENS,
  )
  const transcript = summarized.length === 0
    ? ''
    : chooseDegradedTranscript(summarized, copy, previousSummary, instructions, availableTokens)
  const userMessage = buildSummaryUserMessage(copy, previousSummary, transcript, instructions)
  if (userMessage.trim() === '')
    return { compaction: null, tokensBefore, tokensAfter: tokensBefore }

  const summary = await requestSummary(
    config,
    copy.compaction.system,
    userMessage,
    options.signal,
  )
  const tokensAfter = estimateAiTokens(summary) + keptTokens
  const compaction: ScriptAiCompactionDto = sessions.insertCompaction({
    id: uuid7(),
    conversationId,
    throughMessageId: throughMessage.id,
    summary,
    instructions,
    tokensBefore,
    tokensAfter,
    createdAt: nowIso(),
  })
  sessions.touchConversation(conversationId, nowIso())
  return {
    compaction,
    tokensBefore,
    tokensAfter,
  }
}

function readDigestPreference(preferences: Record<string, string>, key: string, revision: string): boolean {
  const record = parseJsonObject(preferences[key] ?? '')
  if (!record)
    return false
  return record.revision === revision
    && typeof record.text === 'string'
    && record.text.trim() !== ''
}

function sceneBodyForDigest(blocks: ScriptBlock[]): string {
  return blocks
    .map((block, index) => `[${index}] ${block.type}: ${fenceSafe(oneLine(block.text) || '—')}`)
    .join('\n')
}

/**
 * Summarizes an overlong scene with the model and remembers the digest keyed by scene revision.
 *
 * Only runs when the deterministic scene body rendering would truncate; the saved digest replaces
 * the middle excerpt in later turns until that scene changes. Returns true when a new digest was
 * written so the caller can retry an overflowed request.
 */
export async function ensureSceneDigest(options: SceneDigestOptions): Promise<boolean> {
  const { store, state, scriptId, sceneId, config, locale } = options
  const script = state.scripts.find(item => item.id === scriptId)
  if (!script)
    return false
  const scene = script.scenes.find(item => item.id === sceneId)
  if (!scene)
    return false
  const copy = getScriptAiPrompts(locale)
  const blocks = normalizeStoredBlocks(scene.blocks)
  if (blocks.length === 0)
    return false
  const revision = scriptBlocksRevision(blocks)
  const preferenceKey = `${SCENE_DIGEST_PREFERENCE_PREFIX}${scene.id}`
  if (readDigestPreference(state.preferences, preferenceKey, revision))
    return false
  const budget = resolveAiBudget(config)
  const probe = renderSceneBody(
    blocks,
    new Set<string>(),
    copy,
    resolveSceneBodyBudgetChars(budget.thresholdTokens),
  )
  if (!probe.truncated)
    return false

  const maxBodyTokens = Math.max(1000, budget.windowTokens - budget.reservedTokens - SCENE_DIGEST_MAX_OUTPUT_TOKENS)
  const body = truncateToTokenBudget(sceneBodyForDigest(blocks), maxBodyTokens).text
  const request = fillPrompt(copy.sceneDigest.request, {
    title: fenceSafe(scene.title.trim() || copy.context.unnamedScene),
    location: fenceSafe(scene.location.trim() || '—'),
    body,
  })
  const summary = await requestSummary(
    config,
    copy.sceneDigest.system,
    request,
    options.signal,
  )
  const digest = summary.slice(0, SCENE_DIGEST_MAX_CHARS)
  await store.update((draft) => {
    draft.preferences[preferenceKey] = JSON.stringify({
      revision,
      text: digest,
      createdAt: nowIso(),
    })
    return null
  })
  return true
}
