/**
 * Per-script screenplay format preference, stored locally and defaulting from the interface locale.
 *
 * Only an explicit choice is persisted; without one the format follows the UI language (English
 * defaults to the American screenplay layout, Chinese to the Chinese one). The format only affects
 * rendering, never stored scene content or blocks.
 */

import type { ScriptFormat } from '@shared/types'
import type { ComputedRef, Ref } from 'vue'
import { locale } from '@renderer/i18n'
import { isScriptFormat } from '@shared/types'
import { computed, ref } from 'vue'

const KEY_PREFIX = 'lamp:script-format:v1:'

const revision = ref(0)

function storageKey(scriptId: string): string {
  return `${KEY_PREFIX}${scriptId}`
}

export function defaultScriptFormat(lang: 'zh' | 'en'): ScriptFormat {
  return lang === 'en'
    ? 'american'
    : 'chinese'
}

export function readScriptFormat(scriptId: string): ScriptFormat | null {
  try {
    const raw = localStorage.getItem(storageKey(scriptId))
    return isScriptFormat(raw)
      ? raw
      : null
  }
  catch {
    return null
  }
}

export function writeScriptFormat(scriptId: string, format: ScriptFormat): void {
  try {
    localStorage.setItem(storageKey(scriptId), format)
  }
  catch {

  }
  revision.value += 1
}

export interface ScriptFormatState {
  format: ComputedRef<ScriptFormat>
  explicit: ComputedRef<ScriptFormat | null>
  model: ComputedRef<string>
  setFormat: (format: ScriptFormat) => void
}

export function useScriptFormat(scriptId: Ref<string>): ScriptFormatState {
  const explicit = computed<ScriptFormat | null>(() => {
    void revision.value
    return scriptId.value
      ? readScriptFormat(scriptId.value)
      : null
  })

  const format = computed<ScriptFormat>(() =>
    explicit.value ?? defaultScriptFormat(locale.value),
  )

  const setFormat = (next: ScriptFormat): void => {
    if (!scriptId.value || !isScriptFormat(next)) {
      return
    }
    writeScriptFormat(scriptId.value, next)
  }

  const model = computed<string>({
    get: () => format.value,
    set: (value) => {
      if (isScriptFormat(value)) {
        setFormat(value)
      }
    },
  })

  return {
    format,
    explicit,
    model,
    setFormat,
  }
}
