/**
 * Length and normalization rules for script text, shared by main validation and the renderer.
 *
 * Counts Unicode code points instead of UTF-16 units so an emoji costs one character, matching how
 * the limits in `SCRIPT_*_MAX_LENGTH` read to an author.
 */

const CONTROL_PATTERN = /[\p{Cc}\p{Cf}\p{Cs}]/gu

export type ScriptTextRejection
  = | 'required'
    | 'too-long'

export type ScriptTextCheck
  = | { ok: true, value: string }
    | { ok: false, value: string, reason: ScriptTextRejection }

export function normalizeScriptLine(raw: string): string {
  return raw
    .replace(/\s+/gu, ' ')
    .replace(CONTROL_PATTERN, '')
    .trim()
}

export function normalizeScriptBody(raw: string): string {
  return raw
    .replace(/\r\n?/gu, '\n')
    .replace(CONTROL_PATTERN, char => (char === '\n' || char === '\t'
      ? char
      : ''))
    .trim()
}

export function countScriptChars(text: string): number {
  return [
    ...text.replace(/\s+/gu, ''),
  ].length
}

function checkValue(value: string, maxLength: number, allowEmpty: boolean): ScriptTextCheck {
  const length = [...value].length
  if (length === 0) {
    if (allowEmpty) {
      return { ok: true, value }
    }
    return { ok: false, value, reason: 'required' }
  }
  if (length > maxLength) {
    return { ok: false, value, reason: 'too-long' }
  }
  return { ok: true, value }
}

export interface ScriptLineRule {
  maxLength: number
  allowEmpty?: boolean
}

export function checkScriptLine(raw: string, rule: ScriptLineRule): ScriptTextCheck {
  return checkValue(normalizeScriptLine(raw), rule.maxLength, rule.allowEmpty ?? false)
}

export interface ScriptBodyRule {
  maxLength: number
  allowEmpty?: boolean
}

export function checkScriptBody(raw: string, rule: ScriptBodyRule): ScriptTextCheck {
  return checkValue(normalizeScriptBody(raw), rule.maxLength, rule.allowEmpty ?? true)
}
