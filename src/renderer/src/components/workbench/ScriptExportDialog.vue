<script setup lang="ts">
/**
 * Script export dialog: pick format, scene range and watermark, then hand the generated document
 * to the main process folder dialog.
 *
 * Cancelling the folder dialog keeps this dialog open and shows no toast, so the user can adjust the
 * options and try again. Markdown ignores the watermark; HTML and PDF share the same prefilled
 * preference stored per script.
 */

import type { SavedFile, ScriptExportFormat, ScriptSceneSummaryDto } from '@shared/types'
import type { Component } from 'vue'
import Button from '@renderer/components/ui/Button.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import SwitchRow from '@renderer/components/ui/SwitchRow.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptExportPanel } from '@renderer/composables/useScriptExportPanel'
import { useScriptFormat } from '@renderer/composables/useScriptFormat'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { readScriptWatermark, writeScriptWatermark } from '@renderer/utils/script-export-watermark'
import { SCRIPT_WATERMARK_MAX_LENGTH } from '@shared/types'
import { Download, FileCode2, FileDown, FileText, Loader2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

type ExportFormat = ScriptExportFormat | 'pdf'
type ExportRange = 'all' | 'current' | 'custom'

interface FormatOption {
  value: ExportFormat
  label: string
  hint: string
  icon: Component
}

interface RangeOption {
  value: ExportRange
  label: string
  detail: string
  disabled: boolean
}

const { t, locale } = useI18n()
const route = useRoute()
const toast = useToast()
const { detail, scriptId } = useScriptDetail()
const open = useScriptExportPanel()
const { format: scriptFormat } = useScriptFormat(scriptId)

const format = ref<ExportFormat>('markdown')
const range = ref<ExportRange>('all')
const selectedIds = ref<string[]>([])
const watermarkEnabled = ref(true)
const watermarkText = ref('')
const exporting = ref(false)

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

const scenes = computed(() => detail.value?.scenes ?? [])
const totalChars = computed(() => scenes.value.reduce((sum, scene) => sum + scene.contentChars, 0))

const currentScene = computed<{ scene: ScriptSceneSummaryDto, ordinal: number } | null>(() => {
  if (route.name !== 'workbench-write') {
    return null
  }
  const list = scenes.value
  if (list.length === 0) {
    return null
  }
  const wanted = route.query.scene
  const found = typeof wanted === 'string'
    ? list.findIndex(scene => scene.id === wanted)
    : -1
  const index = found >= 0
    ? found
    : 0
  const scene = list[index]
  return scene
    ? { scene, ordinal: index + 1 }
    : null
})

const formatOptions = computed<FormatOption[]>(() => [
  {
    value: 'markdown',
    label: t('script.shell.export.formatMarkdown'),
    hint: t('script.shell.export.formatMarkdownHint'),
    icon: FileText,
  },
  {
    value: 'html',
    label: t('script.shell.export.formatHtml'),
    hint: t('script.shell.export.formatHtmlHint'),
    icon: FileCode2,
  },
  {
    value: 'pdf',
    label: t('script.shell.export.formatPdf'),
    hint: t('script.shell.export.formatPdfHint'),
    icon: FileDown,
  },
])

function formatLabelOf(value: ExportFormat): string {
  return formatOptions.value.find(option => option.value === value)?.label ?? ''
}

const selectedFormatLabel = computed(() => formatLabelOf(format.value))

const rangeOptions = computed<RangeOption[]>(() => {
  const current = currentScene.value
  const selected = selectedIds.value.length
  return [
    {
      value: 'all',
      label: t('script.shell.export.rangeAll'),
      detail: t('script.shell.export.rangeAllMeta', {
        count: scenes.value.length,
        chars: numberFormat.value.format(totalChars.value),
      }),
      disabled: scenes.value.length === 0,
    },
    {
      value: 'current',
      label: t('script.shell.export.rangeCurrent'),
      detail: current
        ? t('script.shell.export.rangeCurrentDetail', {
            index: current.ordinal,
            title: current.scene.title,
          })
        : t('script.shell.export.emptyScript'),
      disabled: !current,
    },
    {
      value: 'custom',
      label: t('script.shell.export.rangeCustom'),
      detail: range.value === 'custom' && selected > 0
        ? t('script.shell.export.rangeCustomSelected', { count: selected })
        : t('script.shell.export.rangeCustomDetail'),
      disabled: scenes.value.length === 0,
    },
  ]
})

const selectedScenes = computed(() => {
  if (range.value === 'all') {
    return scenes.value
  }
  if (range.value === 'current') {
    return currentScene.value
      ? [currentScene.value.scene]
      : []
  }
  const wanted = new Set(selectedIds.value)
  return scenes.value.filter(scene => wanted.has(scene.id))
})

const canSubmit = computed(() => selectedScenes.value.length > 0)

const selectedRangeLabel = computed(() => {
  if (range.value === 'all') {
    return t('script.shell.export.rangeAll')
  }
  if (range.value === 'current') {
    return t('script.shell.export.sceneIndex', { index: currentScene.value?.ordinal ?? 1 })
  }
  return t('script.shell.export.rangeCustomSelected', { count: selectedScenes.value.length })
})

const summary = computed(() => {
  const picked = selectedScenes.value
  if (picked.length === 0) {
    return t('script.shell.export.summaryEmpty')
  }
  const chars = picked.reduce((sum, scene) => sum + scene.contentChars, 0)
  return t('script.shell.export.summary', {
    format: selectedFormatLabel.value,
    range: selectedRangeLabel.value,
    chars: numberFormat.value.format(chars),
  })
})

const subtitle = computed(() => {
  if (!detail.value) {
    return undefined
  }
  return t('script.shell.export.dialogSubtitle', {
    name: detail.value.name,
    count: scenes.value.length,
    chars: numberFormat.value.format(totalChars.value),
  })
})

let hydrating = false

watch(open, async (value) => {
  if (!value) {
    return
  }
  hydrating = true
  format.value = 'markdown'
  range.value = 'all'
  selectedIds.value = scenes.value.map(scene => scene.id)
  exporting.value = false
  const preference = readScriptWatermark(scriptId.value)
  watermarkEnabled.value = preference?.enabled ?? true
  watermarkText.value = (preference?.text ?? detail.value?.name ?? '').slice(0, SCRIPT_WATERMARK_MAX_LENGTH)
  await nextTick()
  hydrating = false
})

watch([watermarkEnabled, watermarkText], () => {
  if (!open.value || hydrating || !scriptId.value) {
    return
  }
  writeScriptWatermark(scriptId.value, {
    enabled: watermarkEnabled.value,
    text: watermarkText.value.slice(0, SCRIPT_WATERMARK_MAX_LENGTH),
  })
})

function setOpen(value: boolean): void {
  if (!exporting.value) {
    open.value = value
  }
}

function toggleScene(sceneId: string, checked: boolean): void {
  if (checked) {
    if (!selectedIds.value.includes(sceneId)) {
      selectedIds.value = [...selectedIds.value, sceneId]
    }
    return
  }
  selectedIds.value = selectedIds.value.filter(id => id !== sceneId)
}

function onToggleScene(sceneId: string, event: Event): void {
  const target = event.target
  if (target instanceof HTMLInputElement) {
    toggleScene(sceneId, target.checked)
  }
}

function selectAllScenes(): void {
  selectedIds.value = scenes.value.map(scene => scene.id)
}

function clearSelection(): void {
  selectedIds.value = []
}

function defaultFileName(value: ExportFormat): string {
  const name = detail.value?.name.trim() || t('script.shell.export.unnamedScript')
  const extension = value === 'markdown'
    ? 'md'
    : value
  const base = range.value === 'current' && currentScene.value
    ? `${name} - ${t('script.shell.export.sceneIndex', { index: currentScene.value.ordinal })}`
    : range.value === 'custom'
      ? `${name} - ${t('script.shell.export.fileNameSelected', { count: selectedScenes.value.length })}`
      : name
  return `${base}.${extension}`
}

async function submit(): Promise<void> {
  if (exporting.value || !canSubmit.value) {
    return
  }
  const currentFormat = format.value
  const sceneIds = selectedScenes.value.map(scene => scene.id)
  const watermark = currentFormat !== 'markdown' && watermarkEnabled.value
    ? watermarkText.value.trim()
    : ''
  const defaultName = defaultFileName(currentFormat)

  exporting.value = true
  try {
    const generated = await call(window.api.scripts.export(scriptId.value, {
      format: currentFormat === 'pdf'
        ? 'html'
        : currentFormat,
      sceneIds,
      watermark,
      scriptFormat: scriptFormat.value,
    }))

    let saved: SavedFile
    if (currentFormat === 'markdown') {
      if (generated.format !== 'markdown') {
        throw new Error('Unexpected export format')
      }
      saved = await call(window.api.files.saveText({
        defaultName,
        content: generated.markdown,
      }))
    }
    else {
      if (generated.format !== 'html') {
        throw new Error('Unexpected export format')
      }
      saved = currentFormat === 'pdf'
        ? await call(window.api.files.savePdf({ defaultName, html: generated.html }))
        : await call(window.api.files.saveText({ defaultName, content: generated.html }))
    }
    if (saved.canceled) {
      return
    }

    toast.show({
      tone: 'success',
      title: t('script.shell.export.exportedToast', {
        count: generated.sceneCount,
        format: formatLabelOf(currentFormat),
      }),
    })
    open.value = false
  }
  catch (cause) {
    const empty = cause instanceof ApiError && cause.name === 'SCRIPT_EXPORT_EMPTY'
    toast.show({
      tone: 'error',
      title: t(empty ? 'script.shell.export.emptyScript' : 'script.shell.export.errorToast'),
    })
  }
  finally {
    exporting.value = false
  }
}
</script>

<template>
  <Modal
    :open="open"
    :title="t('script.shell.export.title')"
    :description="subtitle"
    size="lg"
    :dismissible="!exporting"
    :close="!exporting"
    @update:open="setOpen"
  >
    <div v-if="!detail" class="py-8 text-center text-[13px] text-muted">
      {{ t('script.shell.common.loadingScript') }}
    </div>

    <div v-else-if="scenes.length === 0" class="rounded-card border border-dashed border-line px-6 py-10 text-center text-[13px] text-muted">
      {{ t('script.shell.export.emptyScript') }}
    </div>

    <div v-else class="flex flex-col gap-5">
      <section class="space-y-2.5">
        <div class="flex items-baseline justify-between gap-3">
          <h3 class="text-[12.5px] font-semibold text-ink">
            {{ t('script.shell.export.formatLabel') }}
          </h3>
          <p class="text-[11.5px] text-muted">
            {{ t('script.shell.export.formatHint') }}
          </p>
        </div>
        <div
          class="grid gap-2 sm:grid-cols-3"
          role="group"
          :aria-label="t('script.shell.export.formatLabel')"
        >
          <button
            v-for="option in formatOptions"
            :key="option.value"
            type="button"
            :aria-pressed="format === option.value"
            :disabled="exporting"
            class="flex cursor-pointer items-start gap-2.5 rounded-card border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            :class="format === option.value ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-fill'"
            @click="format = option.value"
          >
            <component
              :is="option.icon"
              class="mt-0.5 size-4 shrink-0"
              :class="format === option.value ? 'text-accent-soft-foreground' : 'text-muted'"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span class="min-w-0">
              <span class="block text-[13px] font-medium text-ink">{{ option.label }}</span>
              <span class="mt-0.5 block text-[11.5px] leading-5 text-muted">{{ option.hint }}</span>
            </span>
          </button>
        </div>
        <p
          v-if="format === 'pdf'"
          class="rounded-card bg-surface-2 px-3 py-2 text-[12px] leading-5 text-ink-soft"
        >
          {{ t('script.shell.export.pdfNote') }}
        </p>
      </section>

      <section class="space-y-2.5 border-t border-line pt-4">
        <div class="flex items-baseline justify-between gap-3">
          <h3 class="text-[12.5px] font-semibold text-ink">
            {{ t('script.shell.export.rangeLabel') }}
          </h3>
          <p class="text-[11.5px] text-muted">
            {{ t('script.shell.export.rangeHint') }}
          </p>
        </div>
        <div
          class="grid gap-2 sm:grid-cols-3"
          role="group"
          :aria-label="t('script.shell.export.rangeLabel')"
        >
          <button
            v-for="option in rangeOptions"
            :key="option.value"
            type="button"
            :aria-pressed="range === option.value"
            :disabled="exporting || option.disabled"
            class="flex cursor-pointer flex-col rounded-card border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            :class="range === option.value ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-fill'"
            @click="range = option.value"
          >
            <span class="text-[13px] font-medium text-ink">{{ option.label }}</span>
            <span class="mt-0.5 text-[11.5px] leading-5 text-muted">{{ option.detail }}</span>
          </button>
        </div>

        <div v-if="range === 'custom'" class="rounded-card border border-line p-2">
          <div class="flex items-center justify-between gap-2 px-1.5 pb-2">
            <span class="text-[11.5px] text-muted">
              {{ t('script.shell.export.selectedCount', { count: selectedIds.length, total: scenes.length }) }}
            </span>
            <div class="flex items-center gap-1">
              <Button
                variant="tertiary"
                size="sm"
                class="h-7 px-2 text-[12px]"
                :disabled="exporting"
                @click="selectAllScenes"
              >
                {{ t('script.shell.export.selectAll') }}
              </Button>
              <Button
                variant="tertiary"
                size="sm"
                class="h-7 px-2 text-[12px]"
                :disabled="exporting"
                @click="clearSelection"
              >
                {{ t('script.shell.export.clearAll') }}
              </Button>
            </div>
          </div>
          <ul class="max-h-56 space-y-0.5 overflow-y-auto">
            <li v-for="(scene, index) in scenes" :key="scene.id">
              <label class="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-[12.5px] text-ink transition-colors hover:bg-fill">
                <input
                  type="checkbox"
                  class="size-3.5 shrink-0 accent-accent"
                  :checked="selectedIds.includes(scene.id)"
                  :disabled="exporting"
                  @change="onToggleScene(scene.id, $event)"
                >
                <span class="shrink-0 font-mono text-[11px] text-muted">
                  {{ t('script.shell.export.sceneIndex', { index: index + 1 }) }}
                </span>
                <span class="min-w-0 flex-1 truncate">{{ scene.title }}</span>
                <span class="shrink-0 text-[11px] text-muted">
                  {{ scene.contentChars > 0
                    ? t('script.shell.export.chars', { chars: numberFormat.format(scene.contentChars) })
                    : t('script.shell.export.sceneEmpty') }}
                </span>
              </label>
            </li>
          </ul>
        </div>
      </section>

      <section class="space-y-2.5 border-t border-line pt-4">
        <div v-if="format === 'markdown'" class="flex items-baseline justify-between gap-3">
          <h3 class="text-[12.5px] font-semibold text-ink">
            {{ t('script.shell.export.watermarkLabel') }}
          </h3>
          <p class="text-[11.5px] text-muted">
            {{ t('script.shell.export.watermarkUnsupported') }}
          </p>
        </div>
        <template v-else>
          <SwitchRow
            v-model="watermarkEnabled"
            :label="t('script.shell.export.watermarkLabel')"
            :description="t('script.shell.export.watermarkHint')"
            :disabled="exporting"
          />
          <Input
            v-if="watermarkEnabled"
            v-model="watermarkText"
            :maxlength="SCRIPT_WATERMARK_MAX_LENGTH"
            :placeholder="t('script.shell.export.watermarkPlaceholder')"
            :aria-label="t('script.shell.export.watermarkLabel')"
            :disabled="exporting"
          />
          <p v-if="!watermarkEnabled || !watermarkText.trim()" class="text-[11.5px] text-muted">
            {{ t('script.shell.export.watermarkOff') }}
          </p>
        </template>
      </section>
    </div>

    <template #footer="{ close }">
      <p class="mr-auto min-w-0 truncate text-[11.5px] text-muted" :title="summary">
        {{ summary }}
      </p>
      <Button variant="ghost" size="sm" :disabled="exporting" @click="close">
        {{ t('script.shell.common.cancel') }}
      </Button>
      <Button
        variant="primary"
        size="sm"
        :disabled="exporting || !canSubmit"
        @click="submit"
      >
        <Loader2 v-if="exporting" class="size-3.5 animate-spin" />
        <Download v-else class="size-3.5" :stroke-width="1.8" />
        {{ exporting ? t('script.shell.export.exporting') : t('script.shell.export.submit', { format: selectedFormatLabel }) }}
      </Button>
    </template>
  </Modal>
</template>
