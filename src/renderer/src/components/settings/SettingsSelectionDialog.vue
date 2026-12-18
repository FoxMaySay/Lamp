<script setup lang="ts">
/**
 * Single-choice settings dialog for short option lists (theme, language): the whole row is a
 * radio, the selected row takes the accent surface and closes the dialog through `select`.
 */

import Button from '@renderer/components/ui/Button.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { useI18n } from 'vue-i18n'

export interface SelectionOption {
  value: string
  label: string
}

const props = defineProps<{
  open: boolean
  title: string
  description?: string
  options: SelectionOption[]
  modelValue: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'select': [value: string]
}>()

const { t } = useI18n()
</script>

<template>
  <Modal
    :open="props.open"
    :title="props.title"
    :description="props.description"
    size="sm"
    @update:open="(value) => emit('update:open', value)"
  >
    <div role="radiogroup" :aria-label="props.title" class="flex flex-col gap-1">
      <button
        v-for="option in props.options"
        :key="option.value"
        type="button"
        role="radio"
        :aria-checked="option.value === props.modelValue"
        class="flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-[13.5px] transition-colors"
        :class="
          option.value === props.modelValue
            ? 'border-accent/45 bg-accent-soft text-ink'
            : 'border-transparent text-ink-soft hover:bg-surface-2 hover:text-ink'
        "
        @click="emit('select', option.value)"
      >
        <span
          class="grid size-4 shrink-0 place-items-center rounded-full border transition-colors"
          :class="option.value === props.modelValue ? 'border-accent bg-accent' : 'border-line-strong'"
        >
          <span v-if="option.value === props.modelValue" class="size-1.5 rounded-full bg-accent-ink" />
        </span>
        <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
      </button>
    </div>

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" @click="close">
        {{ t('app.common.cancel') }}
      </Button>
    </template>
  </Modal>
</template>
