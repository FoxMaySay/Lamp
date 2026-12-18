<script setup lang="ts">
/**
 * One scene group on the storyboard page: shot list plus the inline add-shot form.
 *
 * Shots stay owned by the page so the delete confirmation lives once; this component creates shots
 * for its scene and emits the created DTO for the page to append.
 */

import type { ScriptSceneSummaryDto, ScriptStoryboardDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import Input from '@renderer/components/ui/Input.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import {
  SCRIPT_DESCRIPTION_MAX_LENGTH,
  SCRIPT_STORYBOARD_TITLE_MAX_LENGTH,
} from '@shared/types'
import { checkScriptBody, checkScriptLine } from '@shared/utils/script-text'
import { Loader2, Plus, Trash2 } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  scriptId: string
  scene: ScriptSceneSummaryDto
  index: number
  shots: ScriptStoryboardDto[]
}>()

const emit = defineEmits<{
  created: [shot: ScriptStoryboardDto]
  requestDelete: [shot: ScriptStoryboardDto]
}>()

const { t } = useI18n()
const toast = useToast()

const addOpen = ref(false)
const title = ref('')
const description = ref('')
const touched = ref(false)
const submitting = ref(false)
const submitError = ref('')
const titleInput = ref<InstanceType<typeof Input> | null>(null)

const titleCheck = computed(() => checkScriptLine(title.value, {
  maxLength: SCRIPT_STORYBOARD_TITLE_MAX_LENGTH,
}))

const titleError = computed(() => {
  if (!touched.value || titleCheck.value.ok) {
    return ''
  }
  return titleCheck.value.reason === 'required'
    ? t('script.shell.storyboard.titleRequired')
    : t('script.shell.storyboard.errorTooLong')
})

async function openAdd(): Promise<void> {
  addOpen.value = true
  title.value = ''
  description.value = ''
  touched.value = false
  submitError.value = ''
  await nextTick()
  titleInput.value?.focus()
}

function cancelAdd(): void {
  if (submitting.value) {
    return
  }
  addOpen.value = false
  title.value = ''
  description.value = ''
  touched.value = false
  submitError.value = ''
}

function mapCreateError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.name === 'SCRIPT_TEXT_REQUIRED') {
      return t('script.shell.storyboard.errorRequired')
    }
    if (cause.name === 'SCRIPT_TEXT_TOO_LONG') {
      return t('script.shell.storyboard.errorTooLong')
    }
  }
  return t('script.shell.storyboard.createError')
}

async function submit(): Promise<void> {
  touched.value = true
  if (submitting.value || !titleCheck.value.ok) {
    return
  }
  const descriptionCheck = checkScriptBody(description.value, {
    maxLength: SCRIPT_DESCRIPTION_MAX_LENGTH,
  })
  if (!descriptionCheck.ok) {
    submitError.value = t('script.shell.storyboard.errorTooLong')
    return
  }

  submitting.value = true
  submitError.value = ''
  try {
    const shot = await call(window.api.storyboards.create(props.scriptId, {
      sceneId: props.scene.id,
      title: titleCheck.value.value,
      description: descriptionCheck.value,
    }))
    emit('created', shot)
    toast.show({
      tone: 'success',
      title: t('script.shell.storyboard.createToast'),
    })
    addOpen.value = false
    title.value = ''
    description.value = ''
    touched.value = false
  }
  catch (cause) {
    submitError.value = mapCreateError(cause)
  }
  finally {
    submitting.value = false
  }
}

function indexLabel(index: number): string {
  return String(index + 1).padStart(2, '0')
}
</script>

<template>
  <Card :padded="false" class="overflow-hidden">
    <div class="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
      <span class="font-mono text-[11px] text-muted">
        {{ indexLabel(props.index) }}
      </span>
      <h2 class="min-w-0 truncate text-[13.5px] font-medium text-ink">
        {{ props.scene.title }}
      </h2>
      <Badge v-if="props.scene.location" variant="outline">
        {{ props.scene.location }}
      </Badge>
      <span class="ml-auto font-mono text-[11px] text-muted">
        {{ t('script.shell.storyboard.shotCount', { count: props.shots.length }) }}
      </span>
    </div>

    <ul v-if="props.shots.length > 0" class="divide-y divide-line">
      <li
        v-for="(shot, shotIndex) in props.shots"
        :key="shot.id"
        class="group flex items-start gap-3 px-4 py-3"
      >
        <span class="mt-0.5 w-4 shrink-0 font-mono text-[11px] text-muted">
          {{ indexLabel(shotIndex) }}
        </span>
        <div class="min-w-0 flex-1">
          <p class="text-[13px] font-medium text-ink">
            {{ shot.title }}
          </p>
          <p
            v-if="shot.description"
            class="mt-0.5 text-[12px] leading-5 whitespace-pre-line text-muted"
          >
            {{ shot.description }}
          </p>
        </div>
        <IconButton
          :label="t('script.shell.storyboard.deleteAriaLabel', { title: shot.title })"
          class="size-8"
          @click="emit('requestDelete', shot)"
        >
          <Trash2 class="size-3.5" :stroke-width="1.8" />
        </IconButton>
      </li>
    </ul>

    <div
      class="px-4 py-3"
      :class="props.shots.length > 0 ? 'border-t border-line' : ''"
    >
      <form
        v-if="addOpen"
        class="flex flex-col gap-2.5"
        @submit.prevent="submit"
      >
        <Input
          ref="titleInput"
          v-model="title"
          :placeholder="t('script.shell.storyboard.titlePlaceholder')"
          :aria-label="t('script.shell.storyboard.titleAriaLabel')"
          :maxlength="SCRIPT_STORYBOARD_TITLE_MAX_LENGTH"
          :invalid="Boolean(titleError)"
          :disabled="submitting"
        />
        <Textarea
          v-model="description"
          :rows="3"
          :placeholder="t('script.shell.storyboard.descriptionPlaceholder')"
          :aria-label="t('script.shell.storyboard.descriptionAriaLabel')"
          :maxlength="SCRIPT_DESCRIPTION_MAX_LENGTH"
          :disabled="submitting"
        />
        <p v-if="titleError" role="alert" class="text-[11.5px] leading-5 text-danger">
          {{ titleError }}
        </p>
        <Alert v-if="submitError" tone="error" inline :message="submitError" />
        <div class="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" :disabled="submitting" @click="cancelAdd">
            {{ t('app.common.cancel') }}
          </Button>
          <Button type="submit" variant="primary" size="sm" :disabled="submitting">
            <Loader2 v-if="submitting" class="size-3.5 animate-spin" />
            <Plus v-else class="size-3.5" :stroke-width="1.8" />
            {{ t('script.shell.storyboard.addShot') }}
          </Button>
        </div>
      </form>

      <Button v-else variant="ghost" size="sm" @click="openAdd">
        <Plus class="size-3.5" :stroke-width="1.8" />
        {{ t('script.shell.storyboard.addShot') }}
      </Button>
    </div>
  </Card>
</template>
