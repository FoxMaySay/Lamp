/**
 * Script detail shared by the workbench shell and its child pages.
 *
 * The shell provides the state once and children inject it; that keeps one request behind the
 * sidebar, the stats dialog and every page instead of each view fetching the same document.
 */

import type { ScriptDetailDto } from '@shared/types'
import type { InjectionKey, Ref } from 'vue'
import { call } from '@renderer/lib/api'
import { inject, provide, ref, watch } from 'vue'

export interface ScriptDetailState {
  scriptId: Ref<string>
  detail: Ref<ScriptDetailDto | null>
  loading: Ref<boolean>
  error: Ref<string | null>
  refresh: () => Promise<void>
}

const DETAIL_KEY: InjectionKey<ScriptDetailState> = Symbol('script-detail')

export function provideScriptDetail(scriptId: Ref<string>): ScriptDetailState {
  const detail = ref<ScriptDetailDto | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function refresh(): Promise<void> {
    if (!scriptId.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      detail.value = await call(window.api.scripts.detail(scriptId.value))
    }
    catch (cause) {
      detail.value = null
      error.value = cause instanceof Error
        ? cause.message
        : String(cause)
    }
    finally {
      loading.value = false
    }
  }

  watch(scriptId, refresh, { immediate: true })

  const state: ScriptDetailState = {
    scriptId,
    detail,
    loading,
    error,
    refresh,
  }
  provide(DETAIL_KEY, state)
  return state
}

export function useScriptDetail(): ScriptDetailState {
  const state = inject(DETAIL_KEY)
  if (!state) {
    throw new Error('useScriptDetail() requires a script workbench shell that calls provideScriptDetail()')
  }
  return state
}
