<script setup lang="ts">
/**
 * Click-to-edit text region on the script cover canvas.
 *
 * Display and input share the same typography classes so text does not jump while editing; Enter or
 * blur commits to the dialog draft, Escape restores the previous value without leaving the region.
 */

import { computed, nextTick, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    label: string
    placeholder?: string
    maxlength?: number
    textClass?: string
    padClass?: string
    align?: 'left' | 'center' | 'right'
    minWidth?: string
    disabled?: boolean
  }>(),
  {
    maxlength: 120,
    align: 'left',
    minWidth: '2ch',
    padClass: 'px-1.5 py-0.5',
  },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const editing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

const alignClass = computed(() => ({
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
})[props.align])

const inputStyle = computed(() => `field-sizing: content; min-width: ${props.minWidth}`)

async function startEdit(): Promise<void> {
  if (props.disabled || editing.value) {
    return
  }
  draft.value = props.modelValue
  editing.value = true
  await nextTick()
  inputEl.value?.focus()
  inputEl.value?.select()
}

function commit(): void {
  if (!editing.value) {
    return
  }
  editing.value = false
  emit('update:modelValue', draft.value.trim())
}

function cancel(): void {
  if (!editing.value) {
    return
  }
  editing.value = false
}
</script>

<template>
  <span class="inline-block max-w-full min-w-0 align-baseline">
    <input
      v-if="editing"
      ref="inputEl"
      v-model="draft"
      :maxlength="maxlength"
      :disabled="disabled"
      :aria-label="label"
      :placeholder="placeholder"
      class="min-w-[2ch] max-w-full rounded-md bg-fill shadow-field-focus outline-none placeholder:text-muted placeholder:italic"
      :class="[textClass, padClass, alignClass]"
      :style="inputStyle"
      @blur="commit"
      @keydown.enter.prevent="commit"
      @keydown.esc.stop.prevent="cancel"
    >
    <button
      v-else
      type="button"
      :disabled="disabled"
      :aria-label="label"
      :title="label"
      class="max-w-full cursor-text break-words rounded-md transition-colors hover:bg-fill disabled:cursor-not-allowed"
      :class="[textClass, padClass, alignClass]"
      @click="startEdit"
    >
      <span v-if="modelValue">{{ modelValue }}</span>
      <span v-else class="text-muted italic">{{ placeholder }}</span>
    </button>
  </span>
</template>
