<script setup lang="ts">
/**
 * Compact single-choice control for short option lists (theme, board columns).
 *
 * Clearable groups emit an empty value when the active option is clicked again.
 */

import type { Component } from 'vue'
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import { computed } from 'vue'

export interface SegmentOption {
  value: string
  label: string
  icon?: Component
}

const props = withDefaults(defineProps<{
  options: SegmentOption[]
  ariaLabel?: string
  size?: 'sm' | 'md'
  clearable?: boolean
}>(), {
  clearable: false,
})

const model = defineModel<string>()

const selected = computed({
  get: () => model.value,
  set: (value: string | undefined) => {
    if (value) {
      model.value = value
    }
    else if (props.clearable) {
      model.value = ''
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
    :class="size === 'sm' ? 'text-[13px]' : 'text-[14px]'"
  >
    <ToggleGroupItem
      v-for="option in options"
      :key="option.value"
      :value="option.value"
      class="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-muted transition-colors hover:bg-fill-hover hover:text-ink data-[state=on]:bg-segment data-[state=on]:text-ink data-[state=on]:shadow-soft"
      :class="size === 'sm' ? 'h-7' : 'h-8'"
    >
      <component
        :is="option.icon"
        v-if="option.icon"
        class="size-4 shrink-0"
        :stroke-width="1.8"
      />
      {{ option.label }}
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
