/**
 * Pure script-name rules shared by the create dialog, the inline rename editor and main.
 *
 * Names may contain punctuation, spaces and emoji; the only hard content rule is that they cannot
 * consist solely of symbols. Validation returns a reason and the caller maps it to localized copy.
 */

import { SCRIPT_NAME_MAX_LENGTH } from '../types/script'

export type ScriptNameRejection
  = | 'required'
    | 'too-long'
    | 'symbols-only'

export type ScriptNameCheck
  = | { ok: true, value: string }
    | { ok: false, value: string, reason: ScriptNameRejection }

const CONTROL_PATTERN = /[\p{Cc}\p{Cf}\p{Cs}]/gu
const WORD_PATTERN = /[\p{L}\p{N}]/u

export function normalizeScriptName(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .replace(CONTROL_PATTERN, '')
    .trim()
}

export function checkScriptName(raw: string): ScriptNameCheck {
  const value = normalizeScriptName(raw)
  const length = [...value].length
  if (length === 0) {
    return { ok: false, value, reason: 'required' }
  }
  if (length > SCRIPT_NAME_MAX_LENGTH) {
    return { ok: false, value, reason: 'too-long' }
  }
  if (!WORD_PATTERN.test(value)) {
    return { ok: false, value, reason: 'symbols-only' }
  }
  return { ok: true, value }
}
