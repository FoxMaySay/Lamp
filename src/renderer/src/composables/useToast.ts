/**
 * Toast queue: a module-level queue that dismisses itself.
 *
 * Reka ships a full toast primitive, but this app only needs fire-and-forget confirmations; an
 * owned queue keeps the markup and the aria-live surface under our control.
 */

import { ref } from 'vue'

export type ToastTone = 'success' | 'info' | 'error'

export interface ToastItem {
  id: number
  title: string
  description?: string
  tone: ToastTone
}

const items = ref<ToastItem[]>([])
const MAX_VISIBLE = 3
const DEFAULT_DURATION = 3200

let nextId = 0

function dismiss(id: number): void {
  items.value = items.value.filter(item => item.id !== id)
}

function show(input: Omit<ToastItem, 'id'>, duration = DEFAULT_DURATION): number {
  const id = ++nextId
  items.value = [
    ...items.value,
    { ...input, id },
  ].slice(-MAX_VISIBLE)
  window.setTimeout(dismiss, duration, id)
  return id
}

export function useToast() {
  return { items, show, dismiss }
}
