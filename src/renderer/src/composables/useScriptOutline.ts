/**
 * Outline read and save for one script.
 *
 * The page owns the draft text; this composable owns the persisted copy and the request state, so
 * the leave-guard can compare against the last value the store accepted.
 */

import type { ScriptOutlineDto } from '@shared/types'
import type { Ref } from 'vue'
import { call } from '@renderer/lib/api'
import { ref, watch } from 'vue'

export function useScriptOutline(scriptId: Ref<string>) {
  const outline = ref<ScriptOutlineDto | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    if (!scriptId.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      outline.value = await call(window.api.outline.get(scriptId.value))
    }
    catch (cause) {
      outline.value = null
      error.value = cause instanceof Error
        ? cause.message
        : String(cause)
    }
    finally {
      loading.value = false
    }
  }

  async function save(content: string): Promise<ScriptOutlineDto> {
    const saved = await call(window.api.outline.save(scriptId.value, { content }))
    outline.value = saved
    return saved
  }

  watch(scriptId, load, { immediate: true })

  return { outline, loading, error, load, save }
}
