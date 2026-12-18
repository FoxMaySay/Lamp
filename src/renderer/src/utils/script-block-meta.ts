/**
 * Icons and order for the body block types.
 *
 * Icons live here so the editor toolbar, the Tab menu and the block gutter all draw the same glyph;
 * labels stay in the language packs under `script.editor.blockTypes.*`, keyed by the same type.
 */

import type { ScriptBlockType } from '@shared/types'
import type { Component } from 'vue'
import {
  Activity,
  Aperture,
  ArrowRightLeft,
  Captions,
  Clapperboard,
  MessageSquare,
  Music,
  StickyNote,
  UserRound,
} from 'lucide-vue-next'

export const SCRIPT_BLOCK_ICONS: Record<ScriptBlockType, Component> = {
  scene: Clapperboard,
  action: Activity,
  character: UserRound,
  dialogue: MessageSquare,
  transition: ArrowRightLeft,
  note: StickyNote,
  shot: Aperture,
  sound: Music,
  subtitle: Captions,
}

export const SCRIPT_BLOCK_ORDER: readonly ScriptBlockType[] = [
  'scene',
  'action',
  'character',
  'dialogue',
  'transition',
  'note',
  'shot',
  'sound',
  'subtitle',
]

export function scriptBlockLabelKey(type: ScriptBlockType): string {
  return `script.editor.blockTypes.${type}.label`
}

export function scriptBlockHintKey(type: ScriptBlockType): string {
  return `script.editor.blockTypes.${type}.hint`
}
