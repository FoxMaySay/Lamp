<script setup lang="ts">
/**
 * Destructive confirmation dialog built on Reka UI's focus-managed dialog primitives.
 */

import type { Todo } from '@shared/types'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { useI18n } from 'vue-i18n'

defineProps<{
  open: boolean
  todo: Todo | null
  busy: boolean
  error: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  'confirm': []
}>()

const { t } = useI18n()
</script>

<template>
  <DialogRoot :open="open" @update:open="value => emit('update:open', value)">
    <DialogPortal>
      <DialogOverlay class="dialog-overlay fixed inset-0 z-50 bg-scrim" />
      <DialogContent class="dialog-content fixed left-1/2 top-1/2 z-50 w-[400px] max-w-[calc(100vw-32px)] rounded-lg border border-line-strong bg-raised p-6 shadow-dialog">
        <DialogTitle class="text-heading font-semibold text-fg">
          {{ t('deleteDialog.title') }}
        </DialogTitle>
        <DialogDescription class="mt-2 text-ui text-fg-secondary">
          {{ t('deleteDialog.description', { title: todo?.title ?? '' }) }}
        </DialogDescription>
        <p v-if="error" class="mt-2 text-caption text-danger" role="alert">
          {{ t('errors.delete') }}
        </p>
        <div class="mt-6 flex justify-end gap-2">
          <DialogClose as-child>
            <button
              type="button"
              class="inline-flex h-8 items-center rounded-md border border-line px-3 text-ui text-fg transition-colors duration-100 hover:bg-state-hover active:bg-state-pressed disabled:text-fg-disabled disabled:hover:bg-transparent"
              :disabled="busy"
            >
              {{ t('deleteDialog.cancel') }}
            </button>
          </DialogClose>
          <button
            type="button"
            class="inline-flex h-8 items-center rounded-md px-3 text-ui font-medium text-danger transition-colors duration-100 hover:bg-danger/10 active:bg-state-pressed disabled:text-fg-disabled disabled:hover:bg-transparent"
            :aria-busy="busy"
            :disabled="busy"
            @click="emit('confirm')"
          >
            {{ t('deleteDialog.confirm') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
