/**
 * Storage management state: disk usage overview and WAL-compaction cleanup.
 */

import type { StorageOverviewDto } from '@shared/types'
import { call } from '@renderer/lib/api'
import { ref } from 'vue'

export function useStorageManagement() {
  const overview = ref<StorageOverviewDto | null>(null)
  const loading = ref(false)
  const operating = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    if (loading.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      overview.value = await call(window.api.storage.overview())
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

  async function compact(): Promise<void> {
    if (operating.value) {
      return
    }
    operating.value = true
    try {
      overview.value = await call(window.api.storage.compact())
      error.value = null
    }
    finally {
      operating.value = false
    }
  }

  return {
    overview,
    loading,
    operating,
    error,
    load,
    compact,
  }
}
