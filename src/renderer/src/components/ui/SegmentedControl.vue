<script setup lang="ts">
/**
 * Compact single-choice control for short option lists (theme, filters, script type).
 */

import type { Component } from 'vue'
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import { computed } from 'vue'

export interface SegmentOption {
  value: string
  label: string
  icon?: Component
}

defineProps<{
  options: SegmentOption[]
  ariaLabel?: string
  size?: 'sm' | 'md'
}>()

const model = defineModel<string>()

const selected = computed({
  get: () => model.value,
  set: (value: string | undefined) => {
    if (value) {
      model.value = value
    }
  },
})
</script>

<template>
  <ToggleGroupRoot
    v-model="selected"
    type="single"
    :aria-label="ariaLabel"
    class="inline-flex items-center gap-0.5 rounded-lg bg-fill p-0.5"
    :class="size === 'sm' ? 'text-[12px]' : 'text-[12.5px]'"
  >
    <ToggleGroupItem
      v-for="option in options"
      :key="option.value"
      :value="option.value"
      class="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-muted transition-colors hover:bg-fill-hover hover:text-ink data-[state=on]:bg-segment data-[state=on]:text-ink data-[state=on]:shadow-soft"
      :class="size === 'sm' ? 'h-6' : 'h-7'"
    >
      <component
        :is="option.icon"
        v-if="option.icon"
        class="size-3.5 shrink-0"
        :stroke-width="1.8"
      />
      {{ option.label }}
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
