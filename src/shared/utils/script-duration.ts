/**
 * Heuristic reading and video duration estimates for a scene body.
 *
 * Reading counts every script block except private notes at 300 characters per minute; video paces
 * dialogue at speaking speed, action and shots at reading speed, subtitles slower, and gives sound
 * and structural blocks fixed screen time. Character cue lines and notes carry no screen time.
 */

import type { ScriptBlock, ScriptBlockType } from '../types/script'
import { countScriptChars } from './script-text'

export interface ScriptDurationEstimate {
  readingSeconds: number
  videoSeconds: number
}

export const SCRIPT_READING_CHARS_PER_SECOND = 5
export const SCRIPT_DIALOGUE_CHARS_PER_SECOND = 4
export const SCRIPT_ACTION_CHARS_PER_SECOND = 5
export const SCRIPT_SUBTITLE_CHARS_PER_SECOND = 3
export const SCRIPT_SOUND_BLOCK_SECONDS = 2
export const SCRIPT_STRUCTURE_BLOCK_SECONDS = 1

function blockVideoSeconds(type: ScriptBlockType, chars: number): number {
  if (chars === 0) {
    return 0
  }
  switch (type) {
    case 'dialogue':
      return Math.ceil(chars / SCRIPT_DIALOGUE_CHARS_PER_SECOND)
    case 'action':
    case 'shot':
      return Math.ceil(chars / SCRIPT_ACTION_CHARS_PER_SECOND)
    case 'subtitle':
      return Math.ceil(chars / SCRIPT_SUBTITLE_CHARS_PER_SECOND)
    case 'sound':
      return SCRIPT_SOUND_BLOCK_SECONDS
    case 'scene':
    case 'transition':
      return SCRIPT_STRUCTURE_BLOCK_SECONDS
    case 'character':
    case 'note':
      return 0
  }
}

export function estimateScriptDuration(blocks: ScriptBlock[]): ScriptDurationEstimate {
  let readingChars = 0
  let videoSeconds = 0
  for (const block of blocks) {
    const chars = countScriptChars(block.text)
    if (block.type !== 'note') {
      readingChars += chars
    }
    videoSeconds += blockVideoSeconds(block.type, chars)
  }
  return {
    readingSeconds: Math.ceil(readingChars / SCRIPT_READING_CHARS_PER_SECOND),
    videoSeconds,
  }
}
