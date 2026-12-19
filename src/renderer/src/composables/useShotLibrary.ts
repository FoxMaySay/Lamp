/**
 * Shot library visibility preference: every shot is shown by default, and hidden shots are left
 * out of the editor's shot picker.
 *
 * Stored under `lamp:shot-library:v1` as `{ [shotId]: boolean }` so entries missing from older
 * payloads fall back to visible.
 */

import type { ShotType } from '@shared/types'
import { SHOT_TYPES } from '@shared/types'
import { useStorage } from '@vueuse/core'
import { computed } from 'vue'

const STORAGE_KEY = 'lamp:shot-library:v1'

function allVisible(): Record<ShotType, boolean> {
  const map = {} as Record<ShotType, boolean>
  for (const shot of SHOT_TYPES) {
    map[shot] = true
  }
  return map
}

const stored = useStorage<Partial<Record<ShotType, boolean>>>(STORAGE_KEY, {})

const visible = computed<Record<ShotType, boolean>>(() => {
  const map = allVisible()
  const saved = stored.value ?? {}
  for (const shot of SHOT_TYPES) {
    if (saved[shot] === false) {
      map[shot] = false
    }
  }
  return map
})

const visibleShots = computed(() => SHOT_TYPES.filter(shot => visible.value[shot]))

export function useShotLibrary() {
  function setShotVisible(shot: ShotType, value: boolean): void {
    stored.value = {
      ...(stored.value ?? {}),
      [shot]: value,
    }
  }

  function showAllShots(): void {
    stored.value = allVisible()
  }

  return {
    visible,
    visibleShots,
    setShotVisible,
    showAllShots,
  }
}
