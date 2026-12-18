<script setup lang="ts">
/**
 * Setting row: label and description on the left, toggle on the right.
 */

import { SwitchRoot, SwitchThumb } from 'reka-ui'

defineProps<{
  label: string
  description?: string
}>()

const model = defineModel<boolean>({ default: false })
</script>

<template>
  <div class="flex items-center justify-between gap-6">
    <div class="min-w-0">
      <p class="text-[13.5px] text-ink">
        {{ label }}
      </p>
      <p v-if="description" class="mt-0.5 text-[12px] leading-5 text-muted">
        {{ description }}
      </p>
    </div>
    <SwitchRoot
      v-model="model"
      class="relative h-5 w-9 shrink-0 cursor-pointer rounded-full border border-line bg-default transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent"
    >
      <SwitchThumb
        class="block size-3.5 translate-x-0.5 rounded-full bg-surface shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-[1.15rem] data-[state=checked]:bg-accent-ink"
      />
    </SwitchRoot>
  </div>
</template>
