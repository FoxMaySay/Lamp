<script setup lang="ts">
/**
 * Combobox for entering a location name: arrow keys pick an existing location, typing keeps free
 * input for a new one.
 */

import { ChevronsUpDown } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    id?: string
    modelValue: string
    locations: readonly string[]
    placeholder?: string
    maxlength?: number
    disabled?: boolean
    invalid?: boolean
  }>(),
  { maxlength: undefined },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'submit': []
}>()

const open = ref(false)
const query = ref('')
const highlighted = ref(-1)

const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) {
    return props.locations
  }
  return props.locations.filter(item => item.toLowerCase().includes(keyword))
})

watch(() => props.locations, () => {
  if (!open.value) {
    highlighted.value = -1
  }
})

function openList(): void {
  if (props.disabled || props.locations.length === 0) {
    return
  }
  query.value = ''
  open.value = true
  const current = props.modelValue.trim()
  const index = props.locations.indexOf(current)
  highlighted.value = index
}

function closeList(): void {
  open.value = false
  query.value = ''
  highlighted.value = -1
}

function choose(index: number): void {
  const value = filtered.value[index]
  if (value === undefined) {
    return
  }
  emit('update:modelValue', value)
  closeList()
}

function onInput(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  emit('update:modelValue', value)
  query.value = value
  open.value = props.locations.length > 0
  highlighted.value = filtered.value.length > 0
    ? 0
    : -1
}

function move(delta: -1 | 1): void {
  const list = filtered.value
  if (list.length === 0) {
    return
  }
  if (!open.value) {
    open.value = true
  }
  if (highlighted.value < 0) {
    highlighted.value = delta > 0
      ? 0
      : list.length - 1
  }
  else {
    highlighted.value = (highlighted.value + delta + list.length) % list.length
  }
  const value = list[highlighted.value]
  if (value !== undefined) {
    emit('update:modelValue', value)
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || props.disabled) {
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (props.locations.length === 0) {
      return
    }
    event.preventDefault()
    move(event.key === 'ArrowDown'
      ? 1
      : -1)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    if (open.value && highlighted.value >= 0 && filtered.value[highlighted.value] !== undefined) {
      choose(highlighted.value)
      return
    }
    closeList()
    emit('submit')
    return
  }
  if (event.key === 'Escape') {
    if (!open.value) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    closeList()
  }
}
</script>

<template>
  <div class="relative">
    <input
      :id="id"
      :value="modelValue"
      type="text"
      autocomplete="off"
      :placeholder="placeholder"
      :maxlength="maxlength"
      :disabled="disabled"
      :aria-invalid="invalid || undefined"
      aria-autocomplete="list"
      :aria-expanded="open"
      class="h-9 w-full rounded-xl bg-surface px-3 pr-8 text-[13.5px] text-ink shadow-field transition-shadow outline-none placeholder:text-muted hover:shadow-field-hover focus:shadow-field-focus disabled:cursor-not-allowed disabled:opacity-50"
      :class="invalid ? 'shadow-[0_0_0_1px_var(--danger)]' : ''"
      @input="onInput"
      @focus="openList"
      @click="openList"
      @blur="closeList"
      @keydown="onKeydown"
    >
    <ChevronsUpDown
      class="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted"
      :stroke-width="1.8"
      aria-hidden="true"
    />

    <div
      v-if="open && filtered.length > 0"
      class="absolute top-full right-0 left-0 z-30 mt-1 max-h-44 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-overlay"
      role="listbox"
      @mousedown.prevent.stop
    >
      <button
        v-for="(item, index) in filtered"
        :key="item"
        type="button"
        role="option"
        :aria-selected="index === highlighted"
        class="block w-full cursor-pointer rounded px-2.5 py-1.5 text-left text-[13px] transition-colors"
        :class="index === highlighted ? 'bg-accent-soft text-accent-soft-foreground' : 'text-ink-soft hover:bg-fill'"
        @mouseenter="highlighted = index"
        @click="choose(index)"
      >
        {{ item }}
      </button>
    </div>
  </div>
</template>
