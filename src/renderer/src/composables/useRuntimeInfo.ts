/**
 * Runtime information shared by the sidebar and the settings page, fetched once per window.
 */

import type { AppInfo } from '@shared/types'
import { call } from '@renderer/lib/api'
import { createGlobalState } from '@vueuse/core'
import { ref } from 'vue'

export const useRuntimeInfo = createGlobalState(() => {
  const info = ref<AppInfo | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(force = false): Promise<void> {
    if (loading.value || (info.value && !force)) {
      return
    }
    loading.value = true
    error.value = null
    try {
      info.value = await call(window.api.info())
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

  return { info, loading, error, load }
})
