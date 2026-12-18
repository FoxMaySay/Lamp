<script setup lang="ts">
/**
 * Vertical drag handle for the screenplay workspace side panels.
 *
 * Pointer drags and keyboard arrows both emit clamped widths; the visible 1px accent line only
 * appears on hover, focus or while dragging, keeping the divider quiet at rest. A right-side handle
 * reverses the drag delta because dragging left widens a right panel.
 */

import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: number
    min?: number
    max?: number
    fallback?: number
    label: string
    side?: 'left' | 'right'
  }>(),
  {
    min: 200,
    max: 360,
    fallback: 240,
    side: 'left',
  },
)

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

const strip = ref<HTMLDivElement | null>(null)
const dragging = ref(false)

let startX = 0
let startWidth = 0

const value = computed(() => Math.round(props.modelValue))

function clamp(next: number): number {
  return Math.round(Math.min(props.max, Math.max(props.min, next)))
}

function commit(next: number): void {
  const clamped = clamp(next)
  if (clamped !== props.modelValue) {
    emit('update:modelValue', clamped)
  }
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) {
    return
  }
  event.preventDefault()
  dragging.value = true
  startX = event.clientX
  startWidth = props.modelValue
  strip.value?.setPointerCapture(event.pointerId)
  strip.value?.focus()
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) {
    return
  }
  const delta = event.clientX - startX
  commit(props.side === 'right'
    ? startWidth - delta
    : startWidth + delta)
}

function stopDragging(event: PointerEvent): void {
  if (!dragging.value) {
    return
  }
  dragging.value = false
  if (strip.value?.hasPointerCapture(event.pointerId)) {
    strip.value.releasePointerCapture(event.pointerId)
  }
}

function onKeydown(event: KeyboardEvent): void {
  const step = event.shiftKey
    ? 40
    : 8
  let next: number | null = null
  switch (event.key) {
    case 'ArrowLeft':
      next = props.modelValue + (props.side === 'right'
        ? step
        : -step)
      break
    case 'ArrowRight':
      next = props.modelValue + (props.side === 'right'
        ? -step
        : step)
      break
    case 'Home':
      next = props.min
      break
    case 'End':
      next = props.max
      break
    default:
      return
  }
  event.preventDefault()
  commit(next)
}

function onDoubleClick(): void {
  commit(props.fallback)
}
</script>

<template>
  <div
    ref="strip"
    role="separator"
    aria-orientation="vertical"
    :aria-label="props.label"
    :aria-valuenow="value"
    :aria-valuemin="props.min"
    :aria-valuemax="props.max"
    tabindex="0"
    class="group relative w-3 shrink-0 cursor-col-resize touch-none focus-visible:outline-none"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="stopDragging"
    @pointercancel="stopDragging"
    @keydown="onKeydown"
    @dblclick="onDoubleClick"
  >
    <span
      class="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors"
      :class="dragging ? 'bg-accent' : 'bg-transparent group-hover:bg-accent group-focus-visible:bg-accent'"
    />
  </div>
</template>
