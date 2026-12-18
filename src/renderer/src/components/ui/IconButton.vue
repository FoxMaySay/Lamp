<script setup lang="ts">
/**
 * Square icon-only button with a mandatory accessible label, rendered as a tooltip on hover.
 *
 * Attributes and listeners fall through to the inner Button; `pressed` maps to aria-pressed for
 * toggle controls such as the workspace layout switch and star action.
 */

import Button from './Button.vue'
import Tooltip from './Tooltip.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    label: string
    side?: 'top' | 'right' | 'bottom' | 'left'
    variant?: 'primary' | 'secondary' | 'tertiary' | 'outline' | 'ghost' | 'danger' | 'danger-soft'
    pressed?: boolean
    disabled?: boolean
    class?: string
  }>(),
  { side: 'bottom', variant: 'ghost' },
)
</script>

<template>
  <Tooltip :content="label" :side="side">
    <Button
      :variant="variant"
      size="icon"
      :aria-label="label"
      :aria-pressed="pressed"
      :disabled="disabled"
      :class="props.class"
      v-bind="$attrs"
    >
      <slot />
    </Button>
  </Tooltip>
</template>
