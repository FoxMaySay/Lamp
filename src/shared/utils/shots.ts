/**
 * Shot-type catalog helpers shared by serialization, export and the main-process validators.
 *
 * Stored values stay the English ids from SHOT_TYPES; the labels here are only the canonical
 * Chinese names written into Markdown and printable HTML exports.
 */

import type { ShotType } from '../types/script'
import { SHOT_TYPES } from '../types/script'

export const SHOT_LABELS: Readonly<Record<ShotType, string>> = {
  'extreme-wide': '大远景',
  'wide': '远景',
  'full': '全景',
  'medium': '中景',
  'medium-close': '中近景',
  'close': '近景',
  'close-up': '特写',
  'extreme-close-up': '大特写',
  'over-shoulder': '过肩',
  'reverse': '反打',
  'pov': '主观',
  'low-angle': '仰拍',
  'high-angle': '俯拍',
}

const LABEL_TO_SHOT = new Map<string, ShotType>(SHOT_TYPES.map(shot => [SHOT_LABELS[shot], shot]))

export function shotLabel(shot: ShotType): string {
  return SHOT_LABELS[shot]
}

export function shotFromLabel(label: string): ShotType | null {
  return LABEL_TO_SHOT.get(label.trim()) ?? null
}
