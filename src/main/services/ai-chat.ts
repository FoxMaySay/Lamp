/**
 * One AI chat turn: read the scene from the store, stream the model reply and persist any proposal.
 *
 * The model context is built from stored scene blocks rather than renderer payload, so the proposal's
 * base revision and the text the model saw are the same by construction.
 */

import type {
  AiConfigDto,
  ScriptAiChatBody,
  ScriptAiStreamEvent,
} from '@shared/types'
import type { LocalStore } from '../data/store'
import { normalizeStoredBlocks, scriptBlocksRevision } from '@shared/utils/script-blocks'
import { streamAiChat } from './ai-client'
import { createScriptAiEdit } from './ai-edits'
import { buildScriptAiMessages, parseAiProposalArguments, SCRIPT_AI_TOOL, SCRIPT_AI_TOOL_NAME } from './ai-prompt'
import { DomainError } from './errors'
import { requireScene, requireScript } from './script-access'

export interface RunAiChatTurnOptions {
  store: LocalStore
  scriptId: string
  input: ScriptAiChatBody
  config: AiConfigDto
  signal: AbortSignal
  emit: (event: ScriptAiStreamEvent) => void
}

export async function runAiChatTurn(options: RunAiChatTurnOptions): Promise<void> {
  const { store, scriptId, input, config, signal, emit } = options
  const state = await store.read()
  const script = requireScript(state, scriptId)
  const scene = requireScene(script, input.sceneId)
  const currentBlocks = normalizeStoredBlocks(scene.blocks)
  const characters = script.characters.map(character => ({ id: character.id, name: character.name }))
  const ownedCharacterIds = new Set(characters.map(character => character.id))
  const selectedIds = new Set(input.selectionBlockIds.filter(id => currentBlocks.some(block => block.id === id)))
  const baseRevision = scriptBlocksRevision(currentBlocks)

  const messages = buildScriptAiMessages({
    sceneTitle: scene.title,
    sceneLocation: scene.location,
    blocks: currentBlocks,
    characters,
    selectionBlockIds: [...selectedIds],
    skills: input.skills,
    messages: input.messages,
  })

  const toolCalls = new Map<number, { name: string, arguments: string }>()

  for await (const chunk of streamAiChat(config, {
    messages,
    tools: [SCRIPT_AI_TOOL],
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
    })

    emit({
      type: 'proposal',
      proposal: {
        id: edit.id,
        mode: edit.mode,
        blocks: edit.blocks,
        targetBlockIds: edit.targetBlockIds,
      },
    })
  }

  emit({ type: 'done' })
}
