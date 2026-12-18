<script setup lang="ts">
/**
 * Single-line text input, styled to match the Card surface.
 */

import { cn } from '@renderer/lib/utils'

const props = withDefaults(
  defineProps<{
    id?: string
    type?: 'text' | 'search' | 'url'
    placeholder?: string
    class?: string
  }>(),
  { type: 'text' },
)

const model = defineModel<string>({ default: '' })
</script>

<template>
  <input
    :id="id"
    v-model="model"
    :type="type"
    :placeholder="placeholder"
    :class="
      cn(
        'h-9 w-full rounded-xl bg-surface px-3 text-[13.5px] text-ink shadow-field transition-shadow outline-none placeholder:text-muted hover:shadow-field-hover focus:shadow-field-focus',
        props.class,
      )
    "
  >
</template>
