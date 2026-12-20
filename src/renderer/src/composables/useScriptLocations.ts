/**
 * Location cards state for the locations page, keeping local description updates in sync without
 * refetching the whole list.
 */

import type { ScriptLocationDto } from '@shared/types'
import type { Ref } from 'vue'
import { call } from '@renderer/lib/api'
import { ref, watch } from 'vue'

export function useScriptLocations(scriptId: Ref<string>) {
  const locations = ref<ScriptLocationDto[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    if (!scriptId.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      locations.value = await call(window.api.locations.list(scriptId.value))
    }
    catch (cause) {
      error.value = cause instanceof Error
        ? cause.message
        : String(cause)
    }
    finally {
      loading.value = false
    }
  }

  function replaceLocation(next: ScriptLocationDto): void {
    locations.value = locations.value.map(item => item.id === next.id
      ? next
      : item)
  }

  watch(scriptId, load, { immediate: true })

  return {
    locations,
    loading,
    error,
    load,
    replaceLocation,
  }
}
