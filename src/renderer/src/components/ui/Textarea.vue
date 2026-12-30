<script setup lang="ts">
/**
 * Multi-line field input with the same surface and focus treatment as Input.
 *
 * The textarea grows to fit its value so the owning surface handles overflow.
 */

import { cn } from '@renderer/lib/utils'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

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

function resize(): void {
  const textarea = textareaEl.value
  if (!textarea) {
    return
  }
  textarea.style.height = 'auto'
  textarea.style.height = `${textarea.scrollHeight}px`
}

function focus(): void {
  textareaEl.value?.focus()
  resize()
}

watch(model, () => {
  void nextTick(resize)
})

onMounted(() => {
  resize()
  window.addEventListener('resize', resize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
})

defineExpose({ focus, resize })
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
        'block w-full resize-none overflow-hidden rounded-xl bg-surface px-3.5 py-3 text-[14px] leading-6 text-ink shadow-field transition-shadow outline-none placeholder:text-muted hover:shadow-field-hover focus:shadow-field-focus disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
  />
</template>
