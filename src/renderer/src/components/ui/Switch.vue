<script setup lang="ts">
/**
 * Standalone toggle switch over reka-ui for rows where the label lives outside the control.
 */

import { SwitchRoot, SwitchThumb } from 'reka-ui'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    ariaLabel?: string
  }>(),
  { disabled: false },
)

const model = defineModel<boolean>({ default: false })
</script>

<template>
  <SwitchRoot
    v-model="model"
    :disabled="props.disabled"
    :aria-label="props.ariaLabel"
    class="relative h-5 w-9 shrink-0 cursor-pointer rounded-full border border-line bg-default transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-accent data-[state=checked]:bg-accent"
  >
    <SwitchThumb
      class="block size-3.5 translate-x-0.5 rounded-full bg-surface shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-[1.15rem] data-[state=checked]:bg-accent-ink"
    />
  </SwitchRoot>
</template>
