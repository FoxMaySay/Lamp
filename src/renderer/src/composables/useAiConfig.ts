/**
 * Local AI endpoint configuration state shared by the settings hub and its AI detail pane.
 *
 * Reads and writes go through the main process so chat requests and the settings form always see
 * the same stored values.
 */

import type { AiConfigDto, AiConfigUpdateInput } from '@shared/types'
import { call } from '@renderer/lib/api'
import { ref } from 'vue'

const config = ref<AiConfigDto | null>(null)
const loading = ref(false)
const loadFailed = ref(false)
const saving = ref(false)

async function load(): Promise<void> {
  loading.value = true
  loadFailed.value = false
  try {
    config.value = await call(window.api.ai.config.get())
  }
  catch {
    config.value = null
    loadFailed.value = true
  }
  finally {
    loading.value = false
  }
}

async function save(input: AiConfigUpdateInput): Promise<AiConfigDto> {
  saving.value = true
  try {
    const saved = await call(window.api.ai.config.save(input))
    config.value = saved
    return saved
  }
  finally {
    saving.value = false
  }
}

export function useAiConfig() {
  return {
    config,
    loading,
    loadFailed,
    saving,
    load,
    save,
  }
}
