<script setup lang="ts">
/**
 * Rename dialog: local name validation mirrors the create dialog; the page owns the optimistic
 * update and reports failures back through `error`.
 */

import type { ScriptNameRejection } from '@shared/utils/script-name'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { SCRIPT_NAME_MAX_LENGTH } from '@shared/types'
import { checkScriptName } from '@shared/utils/script-name'
import { Loader2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  initialName: string
  loading: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'submit': [name: string]
}>()

const NAME_ERROR_KEYS: Record<ScriptNameRejection, string> = {
  'required': 'workspace.create.nameError.required',
  'too-long': 'workspace.create.nameError.tooLong',
  'symbols-only': 'workspace.create.nameError.symbolsOnly',
}

const { t } = useI18n()

const name = ref('')
const touched = ref(false)
const nameInput = ref<InstanceType<typeof Input> | null>(null)

const nameCheck = computed(() => checkScriptName(name.value))
const unchanged = computed(() => nameCheck.value.value === props.initialName)

const nameError = computed<string | null>(() => {
  if (!touched.value || nameCheck.value.ok) {
    return null
  }
  return t(NAME_ERROR_KEYS[nameCheck.value.reason], { max: SCRIPT_NAME_MAX_LENGTH })
})

watch(name, () => {
  if (props.open) {
    touched.value = true
  }
}, { flush: 'sync' })

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      return
    }
    name.value = props.initialName
    touched.value = false
    await nextTick()
    touched.value = false
    nameInput.value?.focus()
  },
)

function setOpen(value: boolean): void {
  if (!props.loading) {
    emit('update:open', value)
  }
}

function submit(): void {
  touched.value = true
  if (props.loading || !nameCheck.value.ok || unchanged.value) {
    return
  }
  emit('submit', nameCheck.value.value)
}
</script>

<template>
  <Modal
    :open="open"
    :title="t('workspace.rename.title')"
    size="sm"
    :dismissible="!loading"
    :close="!loading"
    @update:open="setOpen"
  >
    <div class="flex flex-col gap-3">
      <div class="space-y-1.5">
        <Field
          for-id="workspace-rename-name"
          :label="t('workspace.create.nameLabel')"
          :hint="t('workspace.create.nameHint', { max: SCRIPT_NAME_MAX_LENGTH })"
        >
          <Input
            id="workspace-rename-name"
            ref="nameInput"
            v-model="name"
            :maxlength="SCRIPT_NAME_MAX_LENGTH"
            :invalid="Boolean(nameError)"
            :disabled="loading"
            @blur="touched = true"
            @keydown.enter.prevent="submit"
          />
        </Field>
        <p v-if="nameError" role="alert" class="text-[11.5px] leading-5 text-danger">
          {{ nameError }}
        </p>
      </div>

      <Alert v-if="error" tone="error" inline :message="error" />
    </div>

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="loading" @click="close">
        {{ t('app.common.cancel') }}
      </Button>
      <Button
        variant="primary"
        size="sm"
        :disabled="loading || !nameCheck.ok || unchanged"
        @click="submit"
      >
        <Loader2 v-if="loading" class="size-3.5 animate-spin" />
        {{ t('workspace.rename.submit') }}
      </Button>
    </template>
  </Modal>
</template>
