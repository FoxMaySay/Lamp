<script setup lang="ts">
/**
 * Speech-style sub-page: one guided field describing how the character talks, saved explicitly.
 */

import type { ScriptCharacterDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import Field from '@renderer/components/ui/Field.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { characterSaveError } from '@renderer/lib/character-errors'
import { SCRIPT_SPEECH_STYLE_MAX_LENGTH } from '@shared/types'
import { checkScriptBody } from '@shared/utils/script-text'
import { Loader2, Save } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  scriptId: string
  character: ScriptCharacterDto
}>()

const emit = defineEmits<{
  updated: [character: ScriptCharacterDto]
}>()

const { t } = useI18n()
const toast = useToast()

const draft = ref(props.character.speechStyle)
const saved = ref(props.character.speechStyle)
const touched = ref(false)
const saving = ref(false)
const serverError = ref('')

const check = computed(() => checkScriptBody(draft.value, { maxLength: SCRIPT_SPEECH_STYLE_MAX_LENGTH }))
const dirty = computed(() => draft.value !== saved.value)
const length = computed(() => Array.from(draft.value).length)
const displayError = computed(() => {
  if (serverError.value) {
    return serverError.value
  }
  return touched.value && !check.value.ok
    ? t('script.shell.characters.bio.tooLong')
    : ''
})

function onInput(): void {
  serverError.value = ''
}

async function save(): Promise<void> {
  if (saving.value) {
    return
  }
  touched.value = true
  if (!check.value.ok) {
    return
  }
  saving.value = true
  serverError.value = ''
  try {
    const updated = await call(window.api.characters.update(props.scriptId, props.character.id, {
      speechStyle: check.value.value,
    }))
    draft.value = updated.speechStyle
    saved.value = updated.speechStyle
    touched.value = false
    emit('updated', updated)
    toast.show({
      tone: 'success',
      title: t('script.shell.characters.voice.saved'),
    })
  }
  catch (cause) {
    serverError.value = characterSaveError(cause, {
      required: t('script.shell.characters.bio.required'),
      tooLong: t('script.shell.characters.bio.tooLong'),
      fallback: t('script.shell.characters.voice.saveError'),
    })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <section>
    <Card class="flex flex-col gap-4">
      <div>
        <h2 class="text-[14px] font-semibold text-ink">
          {{ t('script.shell.characters.voice.title') }}
        </h2>
        <p class="mt-1 text-[12px] leading-5 text-muted">
          {{ t('script.shell.characters.voice.description') }}
        </p>
      </div>
      <Field
        for-id="character-speech-style"
        :label="t('script.shell.characters.voice.fieldLabel')"
        :hint="t('script.shell.characters.voice.hint', { count: length, max: SCRIPT_SPEECH_STYLE_MAX_LENGTH })"
      >
        <Textarea
          id="character-speech-style"
          v-model="draft"
          :rows="12"
          :maxlength="SCRIPT_SPEECH_STYLE_MAX_LENGTH"
          :placeholder="t('script.shell.characters.voice.placeholder')"
          :disabled="saving"
          @update:model-value="onInput"
        />
      </Field>
      <Alert v-if="displayError" tone="error" inline :message="displayError" />
      <div class="flex justify-end">
        <Button variant="primary" size="sm" :disabled="!dirty || saving" @click="save">
          <Loader2 v-if="saving" class="size-3.5 animate-spin" />
          <Save v-else class="size-3.5" :stroke-width="1.8" />
          {{ t('script.shell.characters.voice.save') }}
        </Button>
      </div>
    </Card>
  </section>
</template>
