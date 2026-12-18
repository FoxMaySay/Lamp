<script setup lang="ts">
/**
 * New-script dialog: live name validation against the shared script-name rule before the IPC
 * create runs; a successful create hands the DTO to the page for its optimistic list update.
 */

import type { ScriptDto, ScriptKind } from '@shared/types'
import type { ScriptNameRejection } from '@shared/utils/script-name'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { ApiError, call } from '@renderer/lib/api'
import { DEFAULT_SCRIPT_KIND, isScriptKind, SCRIPT_KINDS, SCRIPT_NAME_MAX_LENGTH } from '@shared/types'
import { checkScriptName } from '@shared/utils/script-name'
import { Loader2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'created': [script: ScriptDto]
}>()

const NAME_ERROR_KEYS: Record<ScriptNameRejection, string> = {
  'required': 'workspace.create.nameError.required',
  'too-long': 'workspace.create.nameError.tooLong',
  'symbols-only': 'workspace.create.nameError.symbolsOnly',
}

const { t } = useI18n()

const name = ref('')
const kind = ref<ScriptKind>(DEFAULT_SCRIPT_KIND)
const touched = ref(false)
const submitting = ref(false)
const submitError = ref('')
const nameInput = ref<InstanceType<typeof Input> | null>(null)

const nameCheck = computed(() => checkScriptName(name.value))
const canSubmit = computed(() => nameCheck.value.ok)

const nameError = computed<string | null>(() => {
  if (!touched.value) {
    return null
  }
  if (nameCheck.value.ok) {
    return null
  }
  return t(NAME_ERROR_KEYS[nameCheck.value.reason], { max: SCRIPT_NAME_MAX_LENGTH })
})

const kindOptions = computed(() => SCRIPT_KINDS.map(value => ({
  value,
  label: t(`workspace.kind.${value}`),
})))

const kindModel = computed({
  get: () => kind.value as string,
  set: (value: string | undefined) => {
    if (isScriptKind(value)) {
      kind.value = value
    }
  },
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
    name.value = ''
    kind.value = DEFAULT_SCRIPT_KIND
    touched.value = false
    submitting.value = false
    submitError.value = ''
    await nextTick()
    touched.value = false
    nameInput.value?.focus()
  },
)

function setOpen(value: boolean): void {
  if (!submitting.value) {
    emit('update:open', value)
  }
}

function mapCreateError(cause: unknown): string {
  if (cause instanceof ApiError && cause.name === 'INVALID_SCRIPT_KIND') {
    return t('workspace.create.error.invalidKind')
  }
  return t('workspace.create.error.createFailed')
}

async function submit(): Promise<void> {
  touched.value = true
  if (submitting.value || !nameCheck.value.ok) {
    return
  }
  submitting.value = true
  submitError.value = ''
  try {
    const script = await call(window.api.scripts.create({
      name: nameCheck.value.value,
      kind: kind.value,
    }))
    emit('created', script)
    emit('update:open', false)
  }
  catch (cause) {
    submitError.value = mapCreateError(cause)
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <Modal
    :open="open"
    :title="t('workspace.create.title')"
    size="sm"
    :dismissible="!submitting"
    :close="!submitting"
    @update:open="setOpen"
  >
    <div class="flex flex-col gap-4">
      <div class="space-y-1.5">
        <Field
          for-id="workspace-create-name"
          :label="t('workspace.create.nameLabel')"
          :hint="t('workspace.create.nameHint', { max: SCRIPT_NAME_MAX_LENGTH })"
        >
          <Input
            id="workspace-create-name"
            ref="nameInput"
            v-model="name"
            :maxlength="SCRIPT_NAME_MAX_LENGTH"
            :placeholder="t('workspace.create.namePlaceholder')"
            :invalid="Boolean(nameError)"
            :disabled="submitting"
            @blur="touched = true"
            @keydown.enter.prevent="submit"
          />
        </Field>
        <p v-if="nameError" role="alert" class="text-[11.5px] leading-5 text-danger">
          {{ nameError }}
        </p>
      </div>

      <Field :label="t('workspace.create.kindLabel')">
        <SegmentedControl
          v-model="kindModel"
          :options="kindOptions"
          :aria-label="t('workspace.create.kindLabel')"
        />
      </Field>

      <Alert v-if="submitError" tone="error" inline :message="submitError" />
    </div>

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="submitting" @click="close">
        {{ t('workspace.create.cancel') }}
      </Button>
      <Button
        variant="primary"
        size="sm"
        :disabled="submitting || !canSubmit"
        @click="submit"
      >
        <Loader2 v-if="submitting" class="size-3.5 animate-spin" />
        {{ t('workspace.create.submit') }}
      </Button>
    </template>
  </Modal>
</template>
