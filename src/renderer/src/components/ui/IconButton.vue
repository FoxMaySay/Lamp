<script setup lang="ts">
/**
 * Square icon-only button with a mandatory accessible label, rendered as a tooltip on hover.
 */
import Button from './Button.vue'
import Tooltip from './Tooltip.vue'

withDefaults(
  defineProps<{
    label: string
    side?: 'top' | 'right' | 'bottom' | 'left'
    variant?: 'primary' | 'secondary' | 'tertiary' | 'outline' | 'ghost' | 'danger' | 'danger-soft'
  }>(),
  { side: 'bottom', variant: 'ghost' },
)
</script>

<template>
  <Tooltip :content="label" :side="side">
    <Button :variant="variant" size="icon" :aria-label="label">
      <slot />
    </Button>
  </Tooltip>
</template>
