/**
 * One AI chat turn: read the scene from the store, stream the model reply and persist any proposal.
 *
 * The model context is built from stored scene blocks rather than renderer payload, so the proposal's
 * base revision and the text the model saw are the same by construction. Session history comes from
 * the main-process store; this function only streams deltas and returns a proposal through callbacks.
 */

import type {
  AiConfigDto,
  ScriptAiProposalDto,
  ScriptAiSkillSnapshot,
} from '@shared/types'
import type { LocalStore } from '../data/store'
import type { ScriptAiHistoryMessage } from './ai-prompt'
import { normalizeStoredBlocks, scriptBlocksRevision } from '@shared/utils/script-blocks'
import { streamAiChat } from './ai-client'
import { createScriptAiEdit } from './ai-edits'
import { buildScriptAiMessages, buildScriptAiTool, parseAiProposalArguments, SCRIPT_AI_TOOL_NAME } from './ai-prompt'
import { DomainError } from './errors'
import { getAppLocale } from './locale'
import { requireScene, requireScript } from './script-access'

export type AiChatTurnEvent
  = | { type: 'delta', text: string }
    | { type: 'proposal', proposal: ScriptAiProposalDto }

export interface RunAiChatTurnOptions {
  store: LocalStore
  scriptId: string
  sceneId: string
  selectionBlockIds: string[]
  skills: ScriptAiSkillSnapshot[]
  history: ScriptAiHistoryMessage[]
  messageId: string
  config: AiConfigDto
  signal: AbortSignal
  emit: (event: AiChatTurnEvent) => void
}

export async function runAiChatTurn(options: RunAiChatTurnOptions): Promise<void> {
  const { store, scriptId, sceneId, selectionBlockIds, skills, history, messageId, config, signal, emit } = options
  const state = await store.read()
  const script = requireScript(state, scriptId)
  const scene = requireScene(script, sceneId)
  const currentBlocks = normalizeStoredBlocks(scene.blocks)
  const characters = script.characters.map(character => ({ id: character.id, name: character.name }))
  const ownedCharacterIds = new Set(characters.map(character => character.id))
  const selectedIds = new Set(selectionBlockIds.filter(id => currentBlocks.some(block => block.id === id)))
  const baseRevision = scriptBlocksRevision(currentBlocks)

  const locale = await getAppLocale(store)
  const messages = buildScriptAiMessages({
    sceneTitle: scene.title,
    sceneLocation: scene.location,
    blocks: currentBlocks,
    characters,
    selectionBlockIds: [...selectedIds],
    skills,
    messages: history,
  }, locale)

  const toolCalls = new Map<number, { name: string, arguments: string }>()

  for await (const chunk of streamAiChat(config, {
    messages,
    tools: [
      buildScriptAiTool(locale),
    ],
    signal,
  })) {
    if (chunk.type === 'text') {
      emit({ type: 'delta', text: chunk.text })
      continue
    }
    const call = toolCalls.get(chunk.index) ?? { name: '', arguments: '' }
    if (chunk.name)
      call.name = chunk.name
    if (chunk.argumentsDelta)
      call.arguments += chunk.argumentsDelta
    toolCalls.set(chunk.index, call)
  }

  if (signal.aborted)
    return

  const proposalCall = [
    ...toolCalls.values(),
  ].find(call => call.name === SCRIPT_AI_TOOL_NAME)
  if (proposalCall) {
    const parsed = parseAiProposalArguments(proposalCall.arguments, ownedCharacterIds)
    if (!parsed)
      throw new DomainError('AI_OUTPUT_INVALID')

    const targetBlockIds = parsed.mode === 'replace'
      ? currentBlocks.filter(block => selectedIds.has(block.id)).map(block => block.id)
      : []
    if (parsed.mode === 'replace' && targetBlockIds.length === 0)
      throw new DomainError('SCRIPT_AI_SELECTION_REQUIRED')

    const edit = await createScriptAiEdit(store, scriptId, scene.id, {
      mode: parsed.mode,
      blocks: parsed.blocks,
      targetBlockIds,
      baseRevision,
      messageId,
      baseBlocks: currentBlocks,
    })

    emit({
      type: 'proposal',
      proposal: {
        id: edit.id,
        mode: edit.mode,
        blocks: edit.blocks,
        targetBlockIds: edit.targetBlockIds,
        sceneId: edit.sceneId,
        status: edit.status === 'stale'
          ? 'stale'
          : 'pending',
      },
    })
  }
}
