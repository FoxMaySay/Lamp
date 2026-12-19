<script setup lang="ts">
/**
 * Writing settings dialog mounted on the workbench shell: script format, appearance, live script
 * stats, export and archive entries. It closes itself before opening the export dialog so the two
 * modals never stack.
 *
 * Appearance writes the global `.dark` / `.eyecare` theme (never remembered per script); script
 * format is a per-script rendering preference whose default follows the interface locale. The
 * body character count swaps the edited scene's persisted count for its live draft count.
 */

import Button from '@renderer/components/ui/Button.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { useAppearance } from '@renderer/composables/useAppearance'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptExportPanel } from '@renderer/composables/useScriptExportPanel'
import { useScriptFormat } from '@renderer/composables/useScriptFormat'
import { useScriptLiveScene } from '@renderer/composables/useScriptLiveScene'
import { useScriptSettingsPanel } from '@renderer/composables/useScriptSettingsPanel'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { usePreferredDark } from '@vueuse/core'
import { Archive, ArchiveRestore, ChevronRight, Download, Leaf, Moon, Sun } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t, locale } = useI18n()
const { mode } = useAppearance()
const prefersDark = usePreferredDark()
const { detail, scriptId } = useScriptDetail()
const open = useScriptSettingsPanel()
const exportOpen = useScriptExportPanel()
const toast = useToast()
const live = computed(() => useScriptLiveScene(scriptId.value).value)
const { model: scriptFormat } = useScriptFormat(scriptId)
const archiving = ref(false)

function openExport(): void {
  open.value = false
  exportOpen.value = true
}

async function toggleArchive(): Promise<void> {
  const current = detail.value
  if (!current || archiving.value) {
    return
  }
  const nextArchived = current.archivedAt === null
  archiving.value = true
  try {
    const updated = await call(window.api.scripts.update(scriptId.value, { archived: nextArchived }))
    if (detail.value) {
      detail.value = {
        ...detail.value,
        archivedAt: updated.archivedAt,
      }
    }
    toast.show({
      tone: 'success',
      title: nextArchived
        ? t('script.shell.archive.archived')
        : t('script.shell.archive.restored'),
    })
  }
  catch {
    toast.show({
      tone: 'error',
      title: t('script.shell.archive.failed'),
    })
  }
  finally {
    archiving.value = false
  }
}

const backgroundModel = computed({
  get: () => {
    if (mode.value === 'auto') {
      return prefersDark.value ? 'dark' : 'light'
    }
    return mode.value
  },
  set: (value: string | undefined) => {
    if (value === 'light' || value === 'dark' || value === 'eyecare') {
      mode.value = value
    }
  },
})

const backgroundOptions = computed(() => [
  {
    value: 'light',
    label: t('script.shell.background.light'),
    icon: Sun,
  },
  {
    value: 'dark',
    label: t('script.shell.background.dark'),
    icon: Moon,
  },
  {
    value: 'eyecare',
    label: t('script.shell.background.eyecare'),
    icon: Leaf,
  },
])

const formatOptions = computed(() => [
  {
    value: 'chinese',
    label: t('script.shell.format.chinese'),
  },
  {
    value: 'american',
    label: t('script.shell.format.american'),
  },
])

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

const liveStats = computed(() => {
  const stats = detail.value?.stats
  if (!stats) {
    return {
      scriptChars: 0,
      sceneCount: 0,
      characterCount: 0,
      locationCount: 0,
      storyboardCount: 0,
    }
  }
  const current = live.value
  if (!current) {
    return stats
  }
  const saved = detail.value?.scenes.find(scene => scene.id === current.sceneId)
  const draft = !saved
  return {
    ...stats,
    scriptChars: Math.max(0, stats.scriptChars - (saved?.contentChars ?? 0) + current.chars),
    sceneCount: stats.sceneCount + (draft ? 1 : 0),
  }
})

const metrics = computed(() => [
  {
    label: t('script.shell.stats.sceneCount'),
    value: numberFormat.value.format(liveStats.value.sceneCount),
  },
  {
    label: t('script.shell.stats.characterCount'),
    value: numberFormat.value.format(liveStats.value.characterCount),
  },
  {
    label: t('script.shell.stats.locationCount'),
    value: numberFormat.value.format(liveStats.value.locationCount),
  },
  {
    label: t('script.shell.stats.storyboardCount'),
    value: numberFormat.value.format(liveStats.value.storyboardCount),
  },
])
</script>

<template>
  <Modal
    v-model:open="open"
    :title="t('script.shell.write.settingsAriaLabel')"
    size="md"
  >
    <div class="flex flex-col gap-5">
      <section class="space-y-2.5">
        <h3 class="text-[12.5px] font-semibold text-ink">
          {{ t('script.shell.background.title') }}
        </h3>
        <SegmentedControl
          v-model="backgroundModel"
          :options="backgroundOptions"
          :aria-label="t('script.shell.background.title')"
        />
      </section>

      <section class="space-y-2.5 border-t border-line pt-4">
        <h3 class="text-[12.5px] font-semibold text-ink">
          {{ t('script.shell.format.title') }}
        </h3>
        <SegmentedControl
          v-model="scriptFormat"
          :options="formatOptions"
          :aria-label="t('script.shell.format.title')"
        />
        <p class="text-[11.5px] leading-5 text-muted">
          {{ t('script.shell.format.hint') }}
        </p>
      </section>

      <section class="space-y-3 border-t border-line pt-4">
        <h3 class="text-[12.5px] font-semibold text-ink">
          {{ t('script.shell.stats.title') }}
        </h3>
        <div class="rounded-card bg-surface-2 px-4 py-3">
          <p class="text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {{ t('script.shell.stats.scriptChars') }}
          </p>
          <p class="mt-1 font-display text-[26px] leading-tight text-ink">
            {{ numberFormat.format(liveStats.scriptChars) }}
          </p>
        </div>
        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div
            v-for="metric in metrics"
            :key="metric.label"
            class="rounded-card bg-surface-2 px-3 py-2.5"
          >
            <dt class="text-[11px] text-muted">
              {{ metric.label }}
            </dt>
            <dd class="mt-0.5 font-mono text-[15px] text-ink">
              {{ metric.value }}
            </dd>
          </div>
        </dl>
      </section>

      <section class="space-y-2.5 border-t border-line pt-4">
        <h3 class="text-[12.5px] font-semibold text-ink">
          {{ t('script.shell.stats.toolsTitle') }}
        </h3>
        <button
          type="button"
          class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-card border border-line bg-surface px-3.5 py-3 text-left transition-colors hover:bg-fill disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="archiving"
          @click="toggleArchive"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <component
              :is="detail?.archivedAt ? ArchiveRestore : Archive"
              class="size-4 shrink-0 text-muted"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span class="min-w-0">
              <span class="block text-[13px] font-medium text-ink">
                {{ detail?.archivedAt ? t('script.shell.archive.restore') : t('script.shell.archive.archive') }}
              </span>
              <span class="block text-[11.5px] text-muted">
                {{ t('script.shell.archive.hint') }}
              </span>
            </span>
          </span>
          <ChevronRight class="size-4 shrink-0 text-muted" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-card border border-line bg-surface px-3.5 py-3 text-left transition-colors hover:bg-fill"
          @click="openExport"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <Download class="size-4 shrink-0 text-muted" :stroke-width="1.8" aria-hidden="true" />
            <span class="min-w-0">
              <span class="block text-[13px] font-medium text-ink">
                {{ t('script.shell.stats.export') }}
              </span>
              <span class="block text-[11.5px] text-muted">
                {{ t('script.shell.stats.exportHint') }}
              </span>
            </span>
          </span>
          <ChevronRight class="size-4 shrink-0 text-muted" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </section>
    </div>

    <template #footer="{ close }">
      <Button variant="secondary" size="sm" @click="close">
        {{ t('script.shell.workspace.done') }}
      </Button>
    </template>
  </Modal>
</template>
