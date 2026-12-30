<script setup lang="ts">
/**
 * Multi-line text input with the same surface and focus treatment as Input.
 */

import { cn } from '@renderer/lib/utils'
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    id?: string
    rows?: number
    placeholder?: string
    maxlength?: number
    disabled?: boolean
    class?: string
  }>(),
  { rows: 4 },
)

const model = defineModel<string>({ default: '' })

const textareaEl = ref<HTMLTextAreaElement | null>(null)

function focus(): void {
  textareaEl.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <textarea
    :id="id"
    ref="textareaEl"
    v-model="model"
    :rows="rows"
    :placeholder="placeholder"
    :maxlength="maxlength"
    :disabled="disabled"
    :class="
      cn(
        'w-full resize-none rounded-xl bg-surface px-3.5 py-3 text-[14px] leading-6 text-ink shadow-field transition-shadow outline-none placeholder:text-muted hover:shadow-field-hover focus:shadow-field-focus disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
  />
</template>
