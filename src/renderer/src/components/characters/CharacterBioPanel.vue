<script setup lang="ts">
/**
 * Character bio sub-page: name and biography draft with explicit save plus the delete entry.
 */

import type { ScriptCharacterDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { characterSaveError } from '@renderer/lib/character-errors'
import { SCRIPT_DESCRIPTION_MAX_LENGTH, SCRIPT_ENTITY_NAME_MAX_LENGTH } from '@shared/types'
import { checkScriptBody, checkScriptLine } from '@shared/utils/script-text'
import { Loader2, Save, Trash2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  scriptId: string
  character: ScriptCharacterDto
}>()

const emit = defineEmits<{
  updated: [character: ScriptCharacterDto]
  delete: []
}>()

const { t } = useI18n()
const toast = useToast()

const nameDraft = ref(props.character.name)
const bioDraft = ref(props.character.description)
const nameSaved = ref(props.character.name)
const bioSaved = ref(props.character.description)
const touched = ref(false)
const saving = ref(false)
const serverError = ref('')

const nameCheck = computed(() => checkScriptLine(nameDraft.value, { maxLength: SCRIPT_ENTITY_NAME_MAX_LENGTH }))
const bioCheck = computed(() => checkScriptBody(bioDraft.value, { maxLength: SCRIPT_DESCRIPTION_MAX_LENGTH }))
const dirty = computed(() => nameDraft.value !== nameSaved.value || bioDraft.value !== bioSaved.value)
const bioLength = computed(() => Array.from(bioDraft.value).length)

const localError = computed(() => {
  if (!touched.value) {
    return ''
  }
  if (!nameCheck.value.ok) {
    return nameCheck.value.reason === 'required'
      ? t('script.shell.characters.bio.required')
      : t('script.shell.characters.bio.tooLong')
  }
  if (!bioCheck.value.ok) {
    return t('script.shell.characters.bio.tooLong')
  }
  return ''
})

const displayError = computed(() => localError.value || serverError.value)

function onInput(): void {
  serverError.value = ''
}

async function save(): Promise<void> {
  if (saving.value) {
    return
  }
  touched.value = true
  if (!nameCheck.value.ok || !bioCheck.value.ok) {
    return
  }
  saving.value = true
  serverError.value = ''
  try {
    const saved = await call(window.api.characters.update(props.scriptId, props.character.id, {
      name: nameCheck.value.value,
      description: bioCheck.value.value,
    }))
    nameDraft.value = saved.name
    bioDraft.value = saved.description
    nameSaved.value = saved.name
    bioSaved.value = saved.description
    touched.value = false
    emit('updated', saved)
    toast.show({
      tone: 'success',
      title: t('script.shell.characters.bio.saved'),
    })
  }
  catch (cause) {
    serverError.value = characterSaveError(cause, {
      required: t('script.shell.characters.bio.required'),
      tooLong: t('script.shell.characters.bio.tooLong'),
      fallback: t('script.shell.characters.bio.saveError'),
    })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="flex flex-col gap-4">
    <Card class="flex flex-col gap-4">
      <div>
        <h2 class="text-[14px] font-semibold text-ink">
          {{ t('script.shell.characters.bio.title') }}
        </h2>
        <p class="mt-1 text-[12px] leading-5 text-muted">
          {{ t('script.shell.characters.bio.description') }}
        </p>
      </div>
      <Field for-id="character-bio-name" :label="t('script.shell.characters.bio.nameLabel')">
        <Input
          id="character-bio-name"
          v-model="nameDraft"
          :maxlength="SCRIPT_ENTITY_NAME_MAX_LENGTH"
          :disabled="saving"
          @update:model-value="onInput"
          @keydown.enter.prevent="save"
        />
      </Field>
      <Field
        for-id="character-bio-description"
        :label="t('script.shell.characters.bio.fieldLabel')"
        :hint="t('script.shell.characters.bio.hint', { count: bioLength, max: SCRIPT_DESCRIPTION_MAX_LENGTH })"
      >
        <Textarea
          id="character-bio-description"
          v-model="bioDraft"
          :rows="8"
          :maxlength="SCRIPT_DESCRIPTION_MAX_LENGTH"
          :placeholder="t('script.shell.characters.bio.placeholder')"
          :disabled="saving"
          @update:model-value="onInput"
        />
      </Field>
      <Alert v-if="displayError" tone="error" inline :message="displayError" />
      <div class="flex justify-end">
        <Button variant="primary" size="sm" :disabled="!dirty || saving" @click="save">
          <Loader2 v-if="saving" class="size-3.5 animate-spin" />
          <Save v-else class="size-3.5" :stroke-width="1.8" />
          {{ t('script.shell.characters.bio.save') }}
        </Button>
      </div>
    </Card>

    <Card class="flex flex-wrap items-center justify-between gap-4">
      <p class="max-w-lg text-[12px] leading-5 text-muted">
        {{ t('script.shell.characters.delete.hint') }}
      </p>
      <Button variant="danger-soft" size="sm" @click="emit('delete')">
        <Trash2 class="size-3.5" :stroke-width="1.8" />
        {{ t('script.shell.characters.delete.action') }}
      </Button>
    </Card>
  </section>
</template>
