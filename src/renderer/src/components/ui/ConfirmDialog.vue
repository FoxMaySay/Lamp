<script setup lang="ts">
/**
 * Second confirmation for destructive actions, fixed only as a shell.
 *
 * Copy and the confirm handler come from the caller; the dialog supplies the loading state and the
 * inline error slot so the delete flows on different pages cannot drift apart.
 */

import { Loader2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import Alert from './Alert.vue'
import Button from './Button.vue'
import Modal from './Modal.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    message: string
    confirmText: string
    loading?: boolean
    error?: string
  }>(),
  { loading: false, error: '' },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  'confirm': []
}>()

const { t } = useI18n()
</script>

<template>
  <Modal
    :open="props.open"
    :title="props.title"
    :dismissible="!props.loading"
    :close="!props.loading"
    stacked
    size="sm"
    @update:open="(value) => emit('update:open', value)"
  >
    <p class="text-[14px] leading-6 text-ink-soft">
      {{ props.message }}
    </p>
    <slot />
    <Alert v-if="props.error" tone="error" inline class="mt-4" :message="props.error" />

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="props.loading" @click="close">
        {{ t('app.common.cancel') }}
      </Button>
      <Button variant="danger" size="sm" :disabled="props.loading" @click="emit('confirm')">
        <Loader2 v-if="props.loading" class="size-4 animate-spin" />
        {{ props.confirmText }}
      </Button>
    </template>
  </Modal>
</template>
