<script setup lang="ts">
/**
 * One selectable row for editor character menus: icon, truncated label and optional right-hand meta.
 *
 * Highlighting is driven by the parent so keyboard and pointer share the same selected index.
 */

import type { Component } from 'vue'

const props = defineProps<{
  selected: boolean
  icon: Component
  label: string
  meta?: string
  iconAccent?: boolean
}>()

const emit = defineEmits<{
  highlight: []
  choose: []
}>()
</script>

<template>
  <button
    type="button"
    role="option"
    :aria-selected="props.selected"
    class="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors"
    :class="props.selected ? 'bg-accent-soft text-accent-soft-foreground' : 'text-ink-soft hover:bg-fill'"
    @mouseenter="emit('highlight')"
    @click="emit('choose')"
  >
    <component
      :is="props.icon"
      class="size-3.5 shrink-0"
      :class="props.selected || props.iconAccent ? 'text-accent-soft-foreground' : 'text-muted'"
      :stroke-width="1.8"
      aria-hidden="true"
    />
    <span class="min-w-0 flex-1 truncate text-[13.5px]">{{ props.label }}</span>
    <span
      v-if="props.meta"
      class="shrink-0 font-mono text-[11px]"
      :class="props.selected ? 'text-accent-soft-foreground opacity-70' : 'text-muted'"
    >
      {{ props.meta }}
    </span>
  </button>
</template>
