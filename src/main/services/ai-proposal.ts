/**
 * Landing rules for an AI proposal: turn "blocks + mode" into the scene body that should be written.
 *
 * Blocks get fresh ids here, which is why the returned body must not be re-keyed by the caller.
 */

import type { ScriptAiProposalMode, ScriptBlock } from '@shared/types'
import { createScriptBlock } from '@shared/utils/script-blocks'

export interface ScriptAiProposalApplyInput {
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
  targetBlockIds: string[]
}

export type ScriptAiProposalApplyResult
  = | { ok: true, blocks: ScriptBlock[] }
    | { ok: false, reason: 'empty' | 'target-missing' }

function rekeyBlocks(incoming: ScriptBlock[]): ScriptBlock[] {
  return incoming.map(block => createScriptBlock(block.type, block.text, block.characterId))
}

function lastContentIndex(blocks: ScriptBlock[]): number {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    if (blocks[index]?.text.trim())
      return index
  }
  return -1
}

function resolveRange(blocks: ScriptBlock[], ids: string[]): { start: number, end: number } | null {
  const indices = ids.map(id => blocks.findIndex(block => block.id === id))
  if (indices.length === 0 || indices.some(index => index < 0))
    return null
  const start = Math.min(...indices)
  const end = Math.max(...indices)
  return end - start + 1 === indices.length
    ? { start, end }
    : null
}

export function applyScriptAiProposalBlocks(
  blocks: ScriptBlock[],
  input: ScriptAiProposalApplyInput,
): ScriptAiProposalApplyResult {
  const incoming = rekeyBlocks(input.blocks.filter(block => block.text.trim() !== ''))
  if (incoming.length === 0)
    return { ok: false, reason: 'empty' }

  const next = blocks.map(block => ({ ...block }))

  if (input.mode === 'append') {
    const start = Math.max(0, lastContentIndex(next) + 1)
    next.splice(start, 0, ...incoming)
    return { ok: true, blocks: next }
  }

  const range = resolveRange(next, input.targetBlockIds)
  if (!range)
    return { ok: false, reason: 'target-missing' }

  next.splice(range.start, range.end - range.start + 1, ...incoming)
  return { ok: true, blocks: next }
}
