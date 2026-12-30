<script setup lang="ts">
/**
 * Single-line input with field and borderless inline variants.
 *
 * Exposes focus() so inline editors can move the caret in after expanding, and declares `class` so a
 * caller can add layout without fighting attribute merging.
 */

import { cn } from '@renderer/lib/utils'
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    id?: string
    type?: 'text' | 'search' | 'url' | 'email' | 'password' | 'tel' | 'date'
    placeholder?: string
    maxlength?: number
    disabled?: boolean
    invalid?: boolean
    autocomplete?: string
    variant?: 'field' | 'plain'
    class?: string
  }>(),
  { type: 'text', variant: 'field' },
)

const emit = defineEmits<{ blur: [event: FocusEvent] }>()

const model = defineModel<string>({ default: '' })

const inputEl = ref<HTMLInputElement | null>(null)

function focus(): void {
  inputEl.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <input
    :id="id"
    ref="inputEl"
    v-model="model"
    :type="type"
    :placeholder="placeholder"
    :maxlength="maxlength"
    :disabled="disabled"
    :autocomplete="autocomplete"
    :aria-invalid="invalid || undefined"
    :class="
      cn(
        'w-full text-[14px] text-ink transition-colors placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'field'
          ? 'h-9 rounded-xl bg-surface px-3 shadow-field outline-none hover:shadow-field-hover focus:shadow-field-focus'
          : 'rounded-md bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        invalid && variant === 'field' && 'shadow-field-invalid hover:shadow-field-invalid focus:shadow-field-invalid',
        props.class,
      )
    "
    @blur="emit('blur', $event)"
  >
</template>
