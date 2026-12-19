<script setup lang="ts">
/**
 * Soft-delete confirmation dialog for the workbench project home page.
 *
 * Mirrors the workspace trash confirmation: deleting moves the script to the trash where it stays
 * recoverable for the shared retention window, so no typed-name gate is needed.
 */

import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { SCRIPT_TRASH_RETENTION_DAYS } from '@shared/types'
import { Loader2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  scriptName: string
  loading: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'confirm': []
}>()

const { t } = useI18n()

function setOpen(value: boolean): void {
  if (!props.loading) {
    emit('update:open', value)
  }
}
</script>

<template>
  <Modal
    :open="open"
    :title="t('script.shell.deleteDialog.title')"
    :description="t('script.shell.deleteDialog.message', { name: scriptName, days: SCRIPT_TRASH_RETENTION_DAYS })"
    size="sm"
    :dismissible="!loading"
    :close="!loading"
    @update:open="setOpen"
  >
    <Alert v-if="error" tone="error" inline :message="error" />

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="loading" @click="close">
        {{ t('script.shell.common.cancel') }}
      </Button>
      <Button
        variant="danger"
        size="sm"
        :disabled="loading"
        @click="emit('confirm')"
      >
        <Loader2 v-if="loading" class="size-3.5 animate-spin" />
        {{ t('script.shell.overview.deleteConfirm') }}
      </Button>
    </template>
  </Modal>
</template>
