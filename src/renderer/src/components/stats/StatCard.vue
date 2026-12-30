<script setup lang="ts">
/**
 * Statistics overview card: icon tile, label, large count and a short supporting metric.
 */

import type { Component } from 'vue'
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  icon: Component
  label: string
  value: string
  hint: string
  tone?: 'default' | 'success' | 'accent'
}>(), {
  tone: 'default',
})

const tileClass = computed(() => ({
  default: 'bg-surface-2 text-muted',
  success: 'bg-success-soft text-success-soft-foreground',
  accent: 'bg-accent-soft text-accent-soft-foreground',
})[props.tone])
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-soft">
    <div class="flex items-center gap-2.5">
      <span class="grid size-8 shrink-0 place-items-center rounded-lg" :class="tileClass">
        <component :is="icon" class="size-[18px]" :stroke-width="1.8" />
      </span>
      <span class="min-w-0 truncate text-[13px] font-medium text-ink-soft">{{ label }}</span>
    </div>
    <div class="flex flex-col gap-0.5">
      <p class="text-[22px] font-semibold leading-tight tabular-nums text-ink">
        {{ value }}
      </p>
      <p class="text-[12.5px] leading-[18px] text-muted">
        {{ hint }}
      </p>
    </div>
  </div>
</template>
