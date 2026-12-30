/**
 * Desktop update state for the offline build: auto-check preference, version state and the
 * single-flight local check that drives the result dialog.
 */

import type { UpdateCheckResultDto, UpdateStateDto } from '@shared/types'
import { call } from '@renderer/lib/api'
import { ref } from 'vue'

export type UpdateCheckPhase = 'idle' | 'checking' | 'up-to-date' | 'error'

export function useDesktopUpdate() {
  const state = ref<UpdateStateDto | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const phase = ref<UpdateCheckPhase>('idle')
  const result = ref<UpdateCheckResultDto | null>(null)
  const checkError = ref<string | null>(null)

  async function load(): Promise<void> {
    if (loading.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      state.value = await call(window.api.updates.state())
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

  async function setAutoCheck(enabled: boolean): Promise<void> {
    try {
      state.value = await call(window.api.updates.setAutoCheck(enabled))
    }
    catch (cause) {
      throw cause instanceof Error
        ? cause
        : new Error(String(cause))
    }
  }

  async function check(): Promise<void> {
    if (phase.value === 'checking') {
      return
    }
    phase.value = 'checking'
    result.value = null
    checkError.value = null
    try {
      result.value = await call(window.api.updates.check())
      phase.value = 'up-to-date'
    }
    catch (cause) {
      checkError.value = cause instanceof Error
        ? cause.message
        : String(cause)
      phase.value = 'error'
    }
  }

  function dismiss(): void {
    phase.value = 'idle'
  }

  return {
    state,
    loading,
    error,
    phase,
    result,
    checkError,
    load,
    setAutoCheck,
    check,
    dismiss,
  }
}
