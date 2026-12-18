/**
 * Local author profile shared by the settings hub row and its detail pane, loaded once per window.
 */

import type { ProfileDto, ProfileUpdateInput } from '@shared/types'
import { call } from '@renderer/lib/api'
import { createGlobalState } from '@vueuse/core'
import { ref } from 'vue'

export const useSettingsProfile = createGlobalState(() => {
  const profile = ref<ProfileDto | null>(null)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)

  async function load(force = false): Promise<void> {
    if (loading.value || (profile.value && !force)) {
      return
    }
    loading.value = true
    error.value = null
    try {
      profile.value = await call(window.api.profile.get())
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

  async function save(input: ProfileUpdateInput): Promise<ProfileDto> {
    saving.value = true
    try {
      const saved = await call(window.api.profile.save(input))
      profile.value = saved
      error.value = null
      return saved
    }
    finally {
      saving.value = false
    }
  }

  return {
    profile,
    loading,
    saving,
    error,
    load,
    save,
  }
})
