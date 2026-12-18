<script setup lang="ts">
/**
 * Compact single-choice control for short option lists (theme, density, filters).
 */
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import { computed } from 'vue'

export interface SegmentOption {
  value: string
  label: string
}

const model = defineModel<string>()

const selected = computed({
  get: () => model.value,
  set: (value: string | undefined) => {
    if (value) {
      model.value = value
    }
  },
})

defineProps<{
  options: SegmentOption[]
  ariaLabel?: string
  size?: 'sm' | 'md'
}>()
</script>

<template>
  <ToggleGroupRoot
    v-model="selected"
    type="single"
    :aria-label="ariaLabel"
    :class="[
      'inline-flex items-center gap-0.5 rounded-lg bg-fill p-0.5',
      size === 'sm' ? 'text-[12px]' : 'text-[12.5px]',
    ]"
  >
    <ToggleGroupItem
      v-for="option in options"
      :key="option.value"
      :value="option.value"
      :class="[
        'rounded-md px-2.5 py-1 text-muted transition-colors hover:bg-fill-hover hover:text-ink data-[state=on]:bg-segment data-[state=on]:text-ink data-[state=on]:shadow-soft',
        size === 'sm' ? 'h-6' : 'h-7',
      ]"
    >
      {{ option.label }}
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
