<script setup lang="ts">
/**
 * Shared fixed-position popover for editor listboxes: viewport clamping is done by the caller.
 *
 * Positioned with fixed coordinates anchored to the caret or block, keeps the panel above or
 * below the anchor, and stops mousedown so selecting an option never steals focus from the editor.
 */

import { computed } from 'vue'

const props = defineProps<{
  open: boolean
  x: number
  y: number
  placement: 'above' | 'below'
  menuLabel: string
}>()

const rootClass = computed(() => props.placement === 'above'
  ? 'fixed z-50 -translate-y-full pb-2'
  : 'fixed z-50 pt-2')
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.open"
      :class="rootClass"
      :style="{ left: `${props.x}px`, top: `${props.y}px` }"
      role="listbox"
      :aria-label="props.menuLabel"
      @mousedown.prevent.stop
    >
      <slot />
    </div>
  </Teleport>
</template>
