/**
 * Watermark preference of the export dialog, stored per script.
 *
 * Storage is a convenience, not a source of truth: unreadable storage falls back to the built-in
 * defaults (on, prefilled with the script name) instead of surfacing an error nobody can act on.
 */

export interface ScriptWatermarkPreference {
  text: string
  enabled: boolean
}

const KEY_PREFIX = 'inksss:export-watermark:v1:'

function storageKey(scriptId: string): string {
  return `${KEY_PREFIX}${scriptId}`
}

export function readScriptWatermark(scriptId: string): ScriptWatermarkPreference | null {
  try {
    const raw = localStorage.getItem(storageKey(scriptId))
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as Partial<ScriptWatermarkPreference> | null
    if (typeof parsed?.text !== 'string' || typeof parsed.enabled !== 'boolean') {
      return null
    }
    return { text: parsed.text, enabled: parsed.enabled }
  }
  catch {
    return null
  }
}

export function writeScriptWatermark(scriptId: string, preference: ScriptWatermarkPreference): void {
  try {
    localStorage.setItem(storageKey(scriptId), JSON.stringify(preference))
  }
  catch {

  }
}
