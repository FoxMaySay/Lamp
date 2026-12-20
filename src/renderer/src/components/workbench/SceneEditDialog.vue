<script setup lang="ts">
/**
 * Edit dialog for one scene's title and location.
 *
 * Local validation applies the same length and required rules as the main process before emitting
 * the normalized values; server failures come back through the `error` prop.
 */

import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import LocationCombobox from '@renderer/components/workbench/LocationCombobox.vue'
import { SCRIPT_SCENE_LOCATION_MAX_LENGTH, SCRIPT_SCENE_TITLE_MAX_LENGTH } from '@shared/types'
import { checkScriptLine } from '@shared/utils/script-text'
import { Loader2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  mode?: 'create' | 'edit'
  initialTitle: string
  initialLocation: string
  locations?: readonly string[]
  loading: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'submit': [payload: { title: string, location: string }]
}>()

const { t } = useI18n()

const title = ref('')
const location = ref('')
const touched = ref(false)
const titleInput = ref<InstanceType<typeof Input> | null>(null)

const titleCheck = computed(() => checkScriptLine(title.value, { maxLength: SCRIPT_SCENE_TITLE_MAX_LENGTH }))
const locationCheck = computed(() => checkScriptLine(location.value, {
  maxLength: SCRIPT_SCENE_LOCATION_MAX_LENGTH,
  allowEmpty: true,
}))

const localError = computed(() => {
  if (!touched.value) {
    return ''
  }
  if (!titleCheck.value.ok) {
    return titleCheck.value.reason === 'required'
      ? t('script.shell.scenes.titleRequired')
      : t('script.shell.scenes.errorTooLong')
  }
  if (!locationCheck.value.ok) {
    return t('script.shell.scenes.errorTooLong')
  }
  return ''
})

const displayError = computed(() => localError.value || props.error)
const titleKey = computed(() => (props.mode === 'create'
  ? 'script.shell.scenes.createTitle'
  : 'script.shell.scenes.editTitle'))
const locationSuggestions = computed(() => props.locations ?? [])

watch([title, location], () => {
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
    title.value = props.initialTitle
    location.value = props.initialLocation
    touched.value = false
    await nextTick()
    touched.value = false
    titleInput.value?.focus()
  },
)

function setOpen(value: boolean): void {
  if (!props.loading) {
    emit('update:open', value)
  }
}

function submit(): void {
  touched.value = true
  if (props.loading || !titleCheck.value.ok || !locationCheck.value.ok) {
    return
  }
  emit('submit', {
    title: titleCheck.value.value,
    location: locationCheck.value.value,
  })
}
</script>

<template>
  <Modal
    :open="open"
    :title="t(titleKey)"
    size="sm"
    :dismissible="!loading"
    :close="!loading"
    @update:open="setOpen"
  >
    <div class="flex flex-col gap-3">
      <Field for-id="workbench-scene-title" :label="t('script.shell.scenes.fieldTitle')">
        <Input
          id="workbench-scene-title"
          ref="titleInput"
          v-model="title"
          :maxlength="SCRIPT_SCENE_TITLE_MAX_LENGTH"
          :invalid="Boolean(localError)"
          :disabled="loading"
          @keydown.enter.prevent="submit"
        />
      </Field>
      <Field for-id="workbench-scene-location" :label="t('script.shell.scenes.fieldLocation')">
        <LocationCombobox
          id="workbench-scene-location"
          :model-value="location"
          :locations="locationSuggestions"
          :placeholder="t('script.shell.scenes.locationPlaceholder')"
          :maxlength="SCRIPT_SCENE_LOCATION_MAX_LENGTH"
          :disabled="loading"
          @update:model-value="location = $event"
          @submit="submit"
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
        {{ t('script.shell.common.save') }}
      </Button>
    </template>
  </Modal>
</template>
