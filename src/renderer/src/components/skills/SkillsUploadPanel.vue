<script setup lang="ts">
/**
 * Upload tab: pick or drop a local Markdown file, parse it into a draft with shared rules and
 * hand the draft up for preview, installation or clearing. Nothing leaves the renderer.
 */

import type { SkillDraftRejection } from '@shared/utils/skill-markdown'
import type { SkillDraft } from './types'
import Alert from '@renderer/components/ui/Alert.vue'
import { parseSkillMarkdown } from '@shared/utils/skill-markdown'
import { FileText, Loader2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SkillDraftCard from './SkillDraftCard.vue'

type UploadError = SkillDraftRejection | 'unsupported'

const props = defineProps<{
  draft: SkillDraft | null
  operating: boolean
}>()

const emit = defineEmits<{
  'update:draft': [value: SkillDraft | null]
  'open': [draft: SkillDraft]
  'install': [draft: SkillDraft]
  'clear': [draft: SkillDraft]
}>()

const SUPPORTED_FILE = /\.(?:md|markdown|txt)$/iu

const { t } = useI18n()
const fileInput = ref<HTMLInputElement | null>(null)
const parsing = ref(false)
const dragging = ref(false)
const errorCode = ref<UploadError | null>(null)
const selectedMeta = ref<{ name: string, sizeKb: number } | null>(null)

const errorMessage = computed(() => {
  if (!errorCode.value) {
    return ''
  }
  if (errorCode.value === 'unsupported') {
    return t('app.skills.upload.unsupported')
  }
  return t(`app.skills.upload.errors.${errorCode.value}`)
})

function openPicker(): void {
  if (parsing.value) {
    return
  }
  fileInput.value?.click()
}

async function handleFile(file: File): Promise<void> {
  if (parsing.value) {
    return
  }
  if (!SUPPORTED_FILE.test(file.name)) {
    emit('update:draft', null)
    selectedMeta.value = null
    errorCode.value = 'unsupported'
    return
  }
  parsing.value = true
  errorCode.value = null
  selectedMeta.value = {
    name: file.name,
    sizeKb: Math.max(1, Math.round(file.size / 1024)),
  }
  try {
    const raw = await file.text()
    const result = parseSkillMarkdown(file.name, raw)
    if (!result.ok) {
      emit('update:draft', null)
      errorCode.value = result.reason
      return
    }
    emit('update:draft', {
      kind: 'upload',
      fileName: file.name,
      ...result.draft,
    })
  }
  catch {
    emit('update:draft', null)
    errorCode.value = 'empty'
  }
  finally {
    parsing.value = false
  }
}

function onFileSelected(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) {
    void handleFile(file)
  }
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) {
    void handleFile(file)
  }
}

function clearDraft(): void {
  emit('update:draft', null)
  selectedMeta.value = null
  errorCode.value = null
}
</script>

<template>
  <div class="-mx-1 -my-1 flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 py-1">
    <div class="flex items-start gap-2.5">
      <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-soft-foreground">
        <FileText class="size-[18px]" :stroke-width="1.8" />
      </span>
      <div class="min-w-0">
        <h3 class="text-[14px] font-semibold text-ink">
          {{ t('app.skills.upload.title') }}
        </h3>
        <p class="mt-0.5 text-[12px] leading-5 text-muted">
          {{ t('app.skills.upload.desc') }}
        </p>
      </div>
    </div>

    <button
      type="button"
      class="flex h-[180px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border bg-surface-2 px-5 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60"
      :class="dragging ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong'"
      :disabled="parsing"
      @click="openPicker"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <span class="grid size-[52px] place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
        <FileText class="size-6" :stroke-width="1.8" />
      </span>
      <span class="text-[14px] font-semibold text-ink">
        {{ t('app.skills.upload.choose') }}
      </span>
      <span class="max-w-sm text-[12px] leading-5 text-muted">
        {{ t('app.skills.upload.hint') }}
      </span>
    </button>

    <input
      ref="fileInput"
      type="file"
      accept=".md,.markdown,.txt,text/markdown,text/plain"
      class="hidden"
      @change="onFileSelected"
    >

    <div v-if="parsing" class="flex items-center gap-2 text-[12.5px] text-muted">
      <Loader2 class="size-4 animate-spin text-accent-soft-foreground" />
      {{ t('app.skills.upload.validating') }}
    </div>

    <span
      v-if="selectedMeta"
      class="inline-flex w-fit items-center rounded-md border border-line bg-surface-2 px-2 py-1 text-[11.5px] text-ink-soft"
    >
      {{ t('app.skills.upload.selected', { name: selectedMeta.name, size: selectedMeta.sizeKb }) }}
    </span>

    <Alert v-if="errorMessage" tone="error" inline :message="errorMessage" class="w-full" />

    <SkillDraftCard
      v-if="props.draft"
      :draft="props.draft"
      :install-label="t('app.skills.draft.installUpload')"
      :operating="props.operating"
      @open="(draft) => emit('open', draft)"
      @install="(draft) => emit('install', draft)"
      @clear="clearDraft"
    />
  </div>
</template>
