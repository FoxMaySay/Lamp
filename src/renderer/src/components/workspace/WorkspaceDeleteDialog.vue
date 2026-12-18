<script setup lang="ts">
/**
 * Typed-confirmation delete dialog: the destructive button unlocks only after the typed name
 * matches the script name once normalized by the shared rule.
 */

import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { normalizeScriptName } from '@shared/utils/script-name'
import { Loader2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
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

const typedName = ref('')
const input = ref<InstanceType<typeof Input> | null>(null)

const matches = computed(() => normalizeScriptName(typedName.value) === props.scriptName)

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
  if (props.loading || !matches.value) {
    return
  }
  emit('confirm')
}
</script>

<template>
  <Modal
    :open="open"
    :title="t('workspace.delete.title')"
    :description="t('workspace.delete.description', { name: scriptName })"
    size="sm"
    :dismissible="!loading"
    :close="!loading"
    @update:open="setOpen"
  >
    <div class="flex flex-col gap-3">
      <Field
        for-id="workspace-delete-confirm"
        :label="t('workspace.delete.confirmLabel')"
      >
        <Input
          id="workspace-delete-confirm"
          ref="input"
          v-model="typedName"
          :placeholder="t('workspace.delete.confirmPlaceholder', { name: scriptName })"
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
        :disabled="loading || !matches"
        @click="submit"
      >
        <Loader2 v-if="loading" class="size-3.5 animate-spin" />
        {{ t('workspace.delete.submit') }}
      </Button>
    </template>
  </Modal>
</template>
