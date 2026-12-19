<script setup lang="ts">
/**
 * Delete confirmation dialog shared by soft delete and permanent purge.
 *
 * Moving to trash is recoverable so it only asks for confirmation; purging unlocks its destructive
 * button only after the typed name matches the script name once normalized by the shared rule.
 */

import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { SCRIPT_TRASH_RETENTION_DAYS } from '@shared/types'
import { normalizeScriptName } from '@shared/utils/script-name'
import { Loader2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  scriptName: string
  mode: 'trash' | 'purge'
  loading: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'confirm': []
}>()

const { t } = useI18n()

const typedName = ref('')
const input = ref<InstanceType<typeof Input> | null>(null)

const matches = computed(() => normalizeScriptName(typedName.value) === props.scriptName)
const title = computed(() => props.mode === 'purge'
  ? t('workspace.delete.purgeTitle')
  : t('workspace.delete.trashTitle'))
const description = computed(() => props.mode === 'purge'
  ? t('workspace.delete.purgeDescription', { name: props.scriptName })
  : t('workspace.delete.trashDescription', { name: props.scriptName, days: SCRIPT_TRASH_RETENTION_DAYS }))
const submitLabel = computed(() => props.mode === 'purge'
  ? t('workspace.delete.purgeSubmit')
  : t('workspace.delete.trashSubmit'))
const canSubmit = computed(() => props.mode === 'purge'
  ? matches.value
  : true)

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      return
    }
    typedName.value = ''
    await nextTick()
    input.value?.focus()
  },
)

function setOpen(value: boolean): void {
  if (!props.loading) {
    emit('update:open', value)
  }
}

function submit(): void {
  if (props.loading || !canSubmit.value) {
    return
  }
  emit('confirm')
}
</script>

<template>
  <Modal
    :open="open"
    :title="title"
    :description="description"
    size="sm"
    :dismissible="!loading"
    :close="!loading"
    @update:open="setOpen"
  >
    <div class="flex flex-col gap-3">
      <Field
        v-if="mode === 'purge'"
        for-id="workspace-delete-confirm"
        :label="t('workspace.delete.purgeConfirmLabel')"
      >
        <Input
          id="workspace-delete-confirm"
          ref="input"
          v-model="typedName"
          :placeholder="t('workspace.delete.purgeConfirmPlaceholder', { name: scriptName })"
          :disabled="loading"
          @keydown.enter.prevent="submit"
        />
      </Field>

      <Alert v-if="error" tone="error" inline :message="error" />
    </div>

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="loading" @click="close">
        {{ t('app.common.cancel') }}
      </Button>
      <Button
        variant="danger"
        size="sm"
        :disabled="loading || !canSubmit"
        @click="submit"
      >
        <Loader2 v-if="loading" class="size-3.5 animate-spin" />
        {{ submitLabel }}
      </Button>
    </template>
  </Modal>
</template>
