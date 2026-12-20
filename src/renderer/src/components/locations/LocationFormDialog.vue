<script setup lang="ts">
/**
 * Edit dialog for one location card's description.
 *
 * The name is derived from the script body and only shown for context; the description is validated
 * against the shared body rule before emitting the normalized value.
 */

import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { SCRIPT_DESCRIPTION_MAX_LENGTH } from '@shared/types'
import { checkScriptBody } from '@shared/utils/script-text'
import { Loader2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  name: string
  initialDescription: string
  loading: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'submit': [payload: { description: string }]
}>()

const { t } = useI18n()

const description = ref('')
const touched = ref(false)

const descriptionCheck = computed(() => checkScriptBody(description.value, {
  maxLength: SCRIPT_DESCRIPTION_MAX_LENGTH,
}))

const localError = computed(() => {
  if (!touched.value || descriptionCheck.value.ok) {
    return ''
  }
  return t('script.shell.locations.errorTooLong')
})

const displayError = computed(() => localError.value || props.error)

watch(description, () => {
  if (props.open) {
    touched.value = true
  }
}, { flush: 'sync' })

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return
    }
    description.value = props.initialDescription
    touched.value = false
  },
)

function setOpen(value: boolean): void {
  if (!props.loading) {
    emit('update:open', value)
  }
}

function submit(): void {
  touched.value = true
  if (props.loading || !descriptionCheck.value.ok) {
    return
  }
  emit('submit', {
    description: descriptionCheck.value.value,
  })
}
</script>

<template>
  <Modal
    :open="open"
    :title="t('script.shell.locations.editTitle')"
    :description="t('script.shell.locations.editDescription', { name })"
    size="sm"
    :dismissible="!loading"
    :close="!loading"
    @update:open="setOpen"
  >
    <div class="flex flex-col gap-3">
      <Field for-id="workbench-location-description" :label="t('script.shell.locations.descriptionLabel')">
        <Textarea
          id="workbench-location-description"
          v-model="description"
          :rows="5"
          :maxlength="SCRIPT_DESCRIPTION_MAX_LENGTH"
          :placeholder="t('script.shell.locations.descriptionPlaceholder')"
          :disabled="loading"
        />
      </Field>

      <Alert v-if="displayError" tone="error" inline :message="displayError" />
    </div>

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="loading" @click="close">
        {{ t('script.shell.common.cancel') }}
      </Button>
      <Button
        variant="primary"
        size="sm"
        :disabled="loading || Boolean(localError)"
        @click="submit"
      >
        <Loader2 v-if="loading" class="size-3.5 animate-spin" />
        {{ t('script.shell.locations.save') }}
      </Button>
    </template>
  </Modal>
</template>
