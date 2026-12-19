/**
 * Speaker grouping of body blocks: where the dialogue connector starts, continues and breaks.
 *
 * One vertical line belongs to one speaker, and a character block plus the dialogue beneath it share
 * the speaker; switching speaker breaks the line, otherwise two people's lines would read as one.
 * Only adjacent blocks group — an action, sound or transition in between closes the run.
 */

import type { ScriptBlock } from '@shared/types'
import { scriptCharacterName } from '@shared/utils/script-blocks'

export interface ScriptCueSpan {
  start: boolean
  end: boolean
}

export function scriptSpeakerKey(blocks: ScriptBlock[], index: number): string | null {
  const block = blocks[index]
  if (!block) {
    return null
  }

  const ownerKey = (owner: ScriptBlock): string =>
    owner.characterId
      ? `id:${owner.characterId}`
      : `name:${scriptCharacterName(owner.text)}`

  if (block.type === 'character') {
    return ownerKey(block)
  }
  if (block.type !== 'dialogue') {
    return null
  }
  if (block.characterId) {
    return `id:${block.characterId}`
  }

  let cursor = index - 1
  while (blocks[cursor]?.type === 'dialogue') {
    cursor -= 1
  }
  const owner = blocks[cursor]
  return owner?.type === 'character'
    ? ownerKey(owner)
    : null
}

export function scriptCueSpans(blocks: ScriptBlock[]): Array<ScriptCueSpan | null> {
  const keys = blocks.map((_, index) => scriptSpeakerKey(blocks, index))
  return keys.map((key, index) => key
    ? { start: keys[index - 1] !== key, end: keys[index + 1] !== key }
    : null)
}
