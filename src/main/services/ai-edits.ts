/**
 * AI edit records: the proposal the model produced, and the only path that writes it into a scene.
 *
 * A record starts as `pending` with the scene revision it was generated against. Apply re-checks that
 * revision before writing, so a proposal can never overwrite text the model did not see; the body it
 * replaces is kept until the author reverts it. Blocks always come from the stored record, never
 * from the renderer, so apply/revert/discard only accept an edit id.
 */

import type {
  ScriptAiEditDto,
  ScriptAiEditResultDto,
  ScriptAiProposalMode,
  ScriptBlock,
} from '@shared/types'
import type { LocalStore, ScriptAiEditRecord } from '../data/store'
import { nowIso } from '@shared/utils/date'
import {
  normalizeStoredBlocks,
  scriptBlocksRevision,
} from '@shared/utils/script-blocks'
import { uuid7 } from '@shared/utils/uuid7'
import { applyScriptAiProposalBlocks } from './ai-proposal'
import { DomainError } from './errors'
import { toSceneDto, writeSceneBlocks } from './scene'
import { requireScene, requireScript } from './script-access'

export interface ScriptAiEditCreateInput {
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
  targetBlockIds: string[]
  baseRevision: string
  messageId?: string | null
  baseBlocks?: ScriptBlock[]
}

const MAX_STORED_EDITS = 200

function cloneBlocks(blocks: ScriptBlock[]): ScriptBlock[] {
  return blocks.map(block => ({ ...block }))
}

function toDto(record: ScriptAiEditRecord): ScriptAiEditDto {
  return {
    id: record.id,
    sceneId: record.sceneId,
    messageId: record.messageId,
    status: record.status,
    mode: record.mode,
    baseRevision: record.baseRevision,
    targetBlockIds: [...record.targetBlockIds],
    blocks: cloneBlocks(record.blocks),
    createdAt: record.createdAt,
    decidedAt: record.decidedAt,
  }
}

function rowRevision(blocks: ScriptBlock[]): string {
  return scriptBlocksRevision(normalizeStoredBlocks(blocks))
}

function sameHeading(left: ScriptBlock['heading'], right: ScriptBlock['heading']): boolean {
  if (!left || !right)
    return left === right
  return left.number === right.number
    && left.shot === right.shot
    && left.place === right.place
    && left.time === right.time
}

function sameBlock(left: ScriptBlock, right: ScriptBlock): boolean {
  return left.id === right.id
    && left.type === right.type
    && left.text === right.text
    && (left.characterId ?? '') === (right.characterId ?? '')
    && (left.plain ?? false) === (right.plain ?? false)
    && (left.shot ?? '') === (right.shot ?? '')
    && sameHeading(left.heading, right.heading)
}

function canRelocateReplace(current: ScriptBlock[], input: ScriptAiEditCreateInput): boolean {
  if (input.targetBlockIds.length === 0 || !input.baseBlocks || input.baseBlocks.length === 0)
    return false
  for (const id of input.targetBlockIds) {
    const before = input.baseBlocks.find(block => block.id === id)
    const now = current.find(block => block.id === id)
    if (!before || !now || !sameBlock(before, now))
      return false
  }
  return true
}

function requireEdit(state: { aiEdits: ScriptAiEditRecord[] }, scriptId: string, editId: string): ScriptAiEditRecord {
  const edit = state.aiEdits.find(record => record.id === editId && record.scriptId === scriptId)
  if (!edit)
    throw new DomainError('SCRIPT_AI_EDIT_NOT_FOUND')
  return edit
}

function pruneEdits(state: { aiEdits: ScriptAiEditRecord[] }): void {
  if (state.aiEdits.length <= MAX_STORED_EDITS)
    return
  const removable = state.aiEdits
    .filter(record => record.status !== 'pending')
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
  const excess = state.aiEdits.length - MAX_STORED_EDITS
  const drop = new Set(removable.slice(0, excess).map(record => record.id))
  if (drop.size > 0)
    state.aiEdits = state.aiEdits.filter(record => !drop.has(record.id))
}

export async function createScriptAiEdit(
  store: LocalStore,
  scriptId: string,
  sceneId: string,
  input: ScriptAiEditCreateInput,
): Promise<ScriptAiEditDto> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const scene = requireScene(script, sceneId)
    const current = normalizeStoredBlocks(scene.blocks)
    const currentRevision = scriptBlocksRevision(current)
    const now = nowIso()

    let status: 'pending' | 'stale' = 'pending'
    let storedBaseRevision = input.baseRevision
    if (currentRevision !== input.baseRevision) {
      const canRelocate = input.mode === 'append' || canRelocateReplace(current, input)
      if (canRelocate)
        storedBaseRevision = currentRevision
      else
        status = 'stale'
    }
    if (status === 'pending' && !applyScriptAiProposalBlocks(current, {
      mode: input.mode,
      blocks: input.blocks,
      targetBlockIds: input.targetBlockIds,
    }).ok) {
      status = 'stale'
    }

    for (const record of state.aiEdits) {
      if (record.sceneId === sceneId && record.status === 'pending') {
        record.status = 'stale'
        record.updatedAt = now
        record.decidedAt = now
      }
    }

    const record: ScriptAiEditRecord = {
      id: uuid7(),
      scriptId,
      sceneId,
      messageId: input.messageId ?? null,
      status,
      mode: input.mode,
      baseRevision: storedBaseRevision,
      targetBlockIds: input.mode === 'replace'
        ? [...input.targetBlockIds]
        : [],
      blocks: cloneBlocks(input.blocks),
      beforeBlocks: [],
      beforeRevision: '',
      afterRevision: '',
      createdAt: now,
      updatedAt: now,
      decidedAt: status === 'stale'
        ? now
        : null,
    }
    state.aiEdits.push(record)
    pruneEdits(state)
    return toDto(record)
  })
}

export async function applyScriptAiEdit(
  store: LocalStore,
  scriptId: string,
  editId: string,
): Promise<ScriptAiEditResultDto> {
  const outcome = await store.update((state) => {
    const script = requireScript(state, scriptId)
    const edit = requireEdit(state, scriptId, editId)
    if (edit.status !== 'pending')
      throw new DomainError('SCRIPT_AI_EDIT_DECIDED', { status: edit.status })

    const now = nowIso()
    const scene = requireScene(script, edit.sceneId)
    const before = cloneBlocks(normalizeStoredBlocks(scene.blocks))
    const applied = scriptBlocksRevision(before) === edit.baseRevision
      ? applyScriptAiProposalBlocks(before, {
          mode: edit.mode,
          blocks: edit.blocks,
          targetBlockIds: edit.targetBlockIds,
        })
      : null

    if (!applied?.ok) {
      edit.status = 'stale'
      edit.updatedAt = now
      edit.decidedAt = now
      return { stale: true as const }
    }

    const written = writeSceneBlocks(script, scene, applied.blocks, now)
    edit.status = 'applied'
    edit.beforeBlocks = before
    edit.beforeRevision = scriptBlocksRevision(before)
    edit.afterRevision = rowRevision(written)
    edit.updatedAt = now
    edit.decidedAt = now
    return {
      stale: false as const,
      result: {
        edit: toDto(edit),
        scene: toSceneDto(scriptId, scene),
      },
    }
  })

  if (outcome.stale)
    throw new DomainError('SCRIPT_AI_EDIT_STALE')
  return outcome.result
}

export async function revertScriptAiEdit(
  store: LocalStore,
  scriptId: string,
  editId: string,
): Promise<ScriptAiEditResultDto> {
  const outcome = await store.update((state) => {
    const script = requireScript(state, scriptId)
    const edit = requireEdit(state, scriptId, editId)
    if (edit.status !== 'applied')
      throw new DomainError('SCRIPT_AI_EDIT_DECIDED', { status: edit.status })

    const now = nowIso()
    const scene = requireScene(script, edit.sceneId)
    if (rowRevision(scene.blocks) !== edit.afterRevision)
      return { stale: true as const }

    const written = writeSceneBlocks(script, scene, cloneBlocks(edit.beforeBlocks), now)
    edit.status = 'reverted'
    edit.afterRevision = rowRevision(written)
    edit.updatedAt = now
    edit.decidedAt = now
    return {
      stale: false as const,
      result: {
        edit: toDto(edit),
        scene: toSceneDto(scriptId, scene),
      },
    }
  })

  if (outcome.stale)
    throw new DomainError('SCRIPT_AI_EDIT_STALE')
  return outcome.result
}

export async function discardScriptAiEdit(
  store: LocalStore,
  scriptId: string,
  editId: string,
): Promise<ScriptAiEditDto> {
  return store.update((state) => {
    requireScript(state, scriptId)
    const edit = requireEdit(state, scriptId, editId)
    if (edit.status === 'pending') {
      const now = nowIso()
      edit.status = 'discarded'
      edit.updatedAt = now
      edit.decidedAt = now
    }
    return toDto(edit)
  })
}

export async function clearAiEditMessageLinks(store: LocalStore, messageIds: Iterable<string>): Promise<void> {
  const ids = new Set(messageIds)
  if (ids.size === 0)
    return
  const state = await store.read()
  if (!state.aiEdits.some(edit => edit.messageId !== null && ids.has(edit.messageId)))
    return
  await store.update((current) => {
    for (const edit of current.aiEdits) {
      if (edit.messageId !== null && ids.has(edit.messageId))
        edit.messageId = null
    }
  })
}

export async function linkLegacyAiEditMessages(
  store: LocalStore,
  scriptId: string,
  links: ReadonlyArray<{ editId: string, messageId: string }>,
): Promise<void> {
  if (links.length === 0)
    return
  const targets = new Map(links.map(link => [link.editId, link.messageId]))
  const state = await store.read()
  if (!state.aiEdits.some(edit => edit.scriptId === scriptId && edit.messageId === null && targets.has(edit.id)))
    return
  await store.update((current) => {
    for (const edit of current.aiEdits) {
      if (edit.scriptId !== scriptId || edit.messageId !== null)
        continue
      const messageId = targets.get(edit.id)
      if (messageId)
        edit.messageId = messageId
    }
  })
}
