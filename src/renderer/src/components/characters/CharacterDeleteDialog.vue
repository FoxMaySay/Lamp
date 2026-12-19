<script setup lang="ts">
/**
 * Character removal confirmation shared by the character list card action and the detail header.
 *
 * Opening the dialog preloads the scenes that will lose their character links so callers only own
 * the open state and the post-delete navigation or list update.
 */

import type { ScriptCharacterLinkedSceneDto } from '@shared/types'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  scriptId: string
  characterId: string
  characterName: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'deleted': [characterId: string]
}>()

const { t } = useI18n()
const toast = useToast()

const busy = ref(false)
const error = ref('')
const linkedScenes = ref<ScriptCharacterLinkedSceneDto[]>([])
const previewLoading = ref(false)
const previewError = ref(false)
let previewRequest = 0

const title = computed(() => t('script.shell.characters.delete.title'))
const message = computed(() => t('script.shell.characters.delete.message', { name: props.characterName }))
const confirmText = computed(() => t('script.shell.characters.delete.confirm'))

async function loadPreview(): Promise<void> {
  const request = ++previewRequest
  linkedScenes.value = []
  previewError.value = false
  previewLoading.value = true
  try {
    const list = await call(window.api.characters.linkedScenes(props.scriptId, props.characterId))
    if (request === previewRequest) {
      linkedScenes.value = list
    }
  }
  catch {
    if (request === previewRequest) {
      previewError.value = true
    }
  }
  finally {
    if (request === previewRequest) {
      previewLoading.value = false
    }
  }
}

watch(() => [props.open, props.scriptId, props.characterId], ([open]) => {
  error.value = ''
  if (open) {
    void loadPreview()
  }
  else {
    previewRequest += 1
    previewLoading.value = false
  }
}, { immediate: true })

onBeforeUnmount(() => {
  previewRequest += 1
})

function close(): void {
  if (busy.value) {
    return
  }
  emit('update:open', false)
  error.value = ''
}

async function confirm(): Promise<void> {
  if (busy.value || !props.characterId) {
    return
  }
  busy.value = true
  error.value = ''
  try {
    await call(window.api.characters.remove(props.scriptId, props.characterId))
    const removedId = props.characterId
    busy.value = false
    toast.show({
      tone: 'success',
      title: t('script.shell.characters.delete.deleted'),
    })
    emit('deleted', removedId)
    emit('update:open', false)
  }
  catch (cause) {
    error.value = cause instanceof ApiError && cause.name === 'SCRIPT_CHARACTER_HAS_DIALOGUE'
      ? t('script.shell.characters.delete.hasDialogue')
      : t('script.shell.characters.delete.error')
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    :open="open"
    :title="title"
    :message="message"
    :confirm-text="confirmText"
    :loading="busy"
    :error="error"
    @update:open="(value) => { if (!value) close() }"
    @confirm="confirm"
  >
    <div class="mt-3 rounded-xl bg-surface-2 px-3 py-2.5">
      <p v-if="previewLoading" class="text-[12px] text-muted">
        {{ t('script.shell.characters.delete.previewLoading') }}
      </p>
      <p v-else-if="previewError" class="text-[12px] text-muted">
        {{ t('script.shell.characters.delete.linkedLoadError') }}
      </p>
      <template v-else-if="linkedScenes.length > 0">
        <p class="text-[11.5px] font-medium text-ink-soft">
          {{ t('script.shell.characters.delete.linkedTitle', { count: linkedScenes.length }) }}
        </p>
        <ul class="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
          <li v-for="scene in linkedScenes" :key="scene.id" class="truncate text-[12px] text-ink-soft">
            {{ scene.title }}
          </li>
        </ul>
      </template>
      <p v-else class="text-[12px] text-muted">
        {{ t('script.shell.characters.delete.noLinked') }}
      </p>
    </div>
  </ConfirmDialog>
</template>
