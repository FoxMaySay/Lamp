<script setup lang="ts">
/**
 * Single-line text input, styled to match the Card surface.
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
    class?: string
  }>(),
  { type: 'text' },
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
        'h-9 w-full rounded-xl bg-surface px-3 text-[13.5px] text-ink shadow-field transition-shadow outline-none placeholder:text-muted hover:shadow-field-hover focus:shadow-field-focus disabled:cursor-not-allowed disabled:opacity-50',
        invalid && 'shadow-[0_0_0_1px_var(--danger)]',
        props.class,
      )
    "
    @blur="emit('blur', $event)"
  >
</template>
