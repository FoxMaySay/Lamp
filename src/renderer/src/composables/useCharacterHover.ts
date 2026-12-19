/**
 * Pointer-driven portrait preview for the script editor: one delegated handler resolves the
 * character under the cursor and floats the preview after a short intent delay.
 */

import type { ScriptCharacterDto } from '@shared/types'
import { useEventListener } from '@vueuse/core'
import { onScopeDispose, ref } from 'vue'

const SHOW_DELAY = 150
const HIDE_DELAY = 100

export function useCharacterHover(characters: () => ScriptCharacterDto[]) {
  const hovered = ref<ScriptCharacterDto | null>(null)
  let showTimer: number | null = null
  let hideTimer: number | null = null
  let activeKey = ''

  function clearTimers(): void {
    if (showTimer !== null) {
      window.clearTimeout(showTimer)
      showTimer = null
    }
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer)
      hideTimer = null
    }
  }

  function hide(): void {
    clearTimers()
    activeKey = ''
    hovered.value = null
  }

  function scheduleHide(): void {
    clearTimers()
    if (!hovered.value) {
      activeKey = ''
      return
    }
    hideTimer = window.setTimeout(() => {
      hideTimer = null
      hovered.value = null
      activeKey = ''
    }, HIDE_DELAY)
  }

  function resolve(id: string, name: string): ScriptCharacterDto | null {
    if (id) {
      const byId = characters().find(character => character.id === id)
      if (byId) {
        return byId
      }
      if (!name) {
        return null
      }
    }
    const trimmed = name.trim()
    if (!trimmed) {
      return null
    }
    const byName = characters().filter(character => character.name.trim() === trimmed)
    return byName.length === 1
      ? (byName[0] ?? null)
      : null
  }

  function onPointerOver(event: MouseEvent, root: HTMLElement | null): void {
    const target = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-character-id], [data-character-name]')
      : null
    if (!target || !root?.contains(target)) {
      scheduleHide()
      return
    }
    const resolved = resolve(target.dataset.characterId ?? '', target.dataset.characterName ?? '')
    const key = resolved
      ? resolved.id
      : `unknown:${target.dataset.characterId ?? ''}|${target.dataset.characterName ?? ''}`
    if (key === activeKey) {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer)
        hideTimer = null
      }
      return
    }
    clearTimers()
    activeKey = key
    hovered.value = null
    if (!resolved) {
      return
    }
    showTimer = window.setTimeout(() => {
      showTimer = null
      if (activeKey === key) {
        hovered.value = resolved
      }
    }, SHOW_DELAY)
  }

  useEventListener(window, 'keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      hide()
    }
  })

  useEventListener(window, 'scroll', hide, { capture: true, passive: true })

  onScopeDispose(clearTimers)

  return {
    hovered,
    onPointerOver,
    hide,
  }
}
