<script setup lang="ts">
/**
 * Typed-confirmation delete dialog for the workbench project home page.
 *
 * Mirrors the workspace delete dialog but uses the screenplay shell copy; the destructive button
 * unlocks only once the typed name matches the script name under the shared normalization rule.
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
    :title="t('script.shell.deleteDialog.title')"
    :description="t('script.shell.deleteDialog.message', { name: scriptName })"
    size="sm"
    :dismissible="!loading"
    :close="!loading"
    @update:open="setOpen"
  >
    <div class="flex flex-col gap-3">
      <Field
        for-id="workbench-delete-confirm"
        :label="t('script.shell.deleteDialog.fieldLabel')"
        :hint="t('script.shell.deleteDialog.hint')"
      >
        <Input
          id="workbench-delete-confirm"
          ref="input"
          v-model="typedName"
          :disabled="loading"
          @keydown.enter.prevent="submit"
        />
      </Field>

      <Alert v-if="error" tone="error" inline :message="error" />
    </div>

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="loading" @click="close">
        {{ t('script.shell.common.cancel') }}
      </Button>
      <Button
        variant="danger"
        size="sm"
        :disabled="loading || !matches"
        @click="submit"
      >
        <Loader2 v-if="loading" class="size-3.5 animate-spin" />
        {{ t('script.shell.common.deleteScript') }}
      </Button>
    </template>
  </Modal>
</template>
