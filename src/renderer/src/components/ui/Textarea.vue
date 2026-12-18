<script setup lang="ts">
/**
 * Multi-line input used by the synopsis composer.
 */

import { cn } from '@renderer/lib/utils'

const props = withDefaults(
  defineProps<{
    id?: string
    rows?: number
    placeholder?: string
    class?: string
  }>(),
  { rows: 4 },
)

const model = defineModel<string>({ default: '' })
</script>

<template>
  <textarea
    :id="id"
    v-model="model"
    :rows="rows"
    :placeholder="placeholder"
    :class="
      cn(
        'w-full resize-none rounded-xl bg-surface px-3.5 py-3 text-[14px] leading-6 text-ink shadow-field transition-shadow outline-none placeholder:text-muted hover:shadow-field-hover focus:shadow-field-focus',
        props.class,
      )
    "
  />
</template>
