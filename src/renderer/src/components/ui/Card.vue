<script setup lang="ts">
/**
 * Surface container: one border, one shadow, one radius, shared by every panel in the app.
 */
import { cn } from '@renderer/lib/utils'

const props = withDefaults(
  defineProps<{
    as?: string
    padded?: boolean
    class?: string
  }>(),
  { as: 'div', padded: true },
)
</script>

<template>
  <component
    :is="as"
    :class="cn('rounded-card bg-surface shadow-soft', padded && 'p-5', props.class)"
  >
    <slot />
  </component>
</template>
