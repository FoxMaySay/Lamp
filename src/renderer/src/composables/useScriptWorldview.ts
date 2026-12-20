/**
 * Worldview read and save for one script.
 *
 * The page owns the draft text; this composable owns the persisted copy and the request state, so
 * the leave-guard can compare against the last value the store accepted.
 */

import type { ScriptWorldviewDto } from '@shared/types'
import type { Ref } from 'vue'
import { call } from '@renderer/lib/api'
import { ref, watch } from 'vue'

export function useScriptWorldview(scriptId: Ref<string>) {
  const worldview = ref<ScriptWorldviewDto | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    if (!scriptId.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      worldview.value = await call(window.api.worldview.get(scriptId.value))
    }
    catch (cause) {
      worldview.value = null
      error.value = cause instanceof Error
        ? cause.message
        : String(cause)
    }
    finally {
      loading.value = false
    }
  }

  async function save(content: string): Promise<ScriptWorldviewDto> {
    const saved = await call(window.api.worldview.save(scriptId.value, { content }))
    worldview.value = saved
    return saved
  }

  watch(scriptId, load, { immediate: true })

  return {
    worldview,
    loading,
    error,
    load,
    save,
  }
}
