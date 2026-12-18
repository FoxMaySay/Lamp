/**
 * Left and right panel widths of the screenplay workspace: remembered after dragging, kept across restarts.
 *
 * Only the pixel value is stored and it is clamped on read, so changing the limits later never
 * strands an old value off-screen.
 */

import { useStorage } from '@vueuse/core'
import { computed } from 'vue'

const STORAGE_KEY = 'inksss:script-panel-widths'

export const PANEL_WIDTH_LIMITS = {
  left: { fallback: 240, min: 200, max: 360 },
  right: { fallback: 380, min: 300, max: 560 },
} as const

export type PanelSide = keyof typeof PANEL_WIDTH_LIMITS

export function clampPanelWidth(side: PanelSide, value: number): number {
  const limit = PANEL_WIDTH_LIMITS[side]
  return Math.round(Math.min(limit.max, Math.max(limit.min, value)))
}

export function useScriptPanelWidths() {
  const storedLeft = useStorage<number>(STORAGE_KEY, PANEL_WIDTH_LIMITS.left.fallback)
  const storedRight = useStorage<number>(`${STORAGE_KEY}:right`, PANEL_WIDTH_LIMITS.right.fallback)

  const leftWidth = computed({
    get: () => clampPanelWidth('left', storedLeft.value),
    set: (value: number) => {
      storedLeft.value = clampPanelWidth('left', value)
    },
  })

  const rightWidth = computed({
    get: () => clampPanelWidth('right', storedRight.value),
    set: (value: number) => {
      storedRight.value = clampPanelWidth('right', value)
    },
  })

  return { leftWidth, rightWidth }
}
