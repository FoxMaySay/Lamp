<script setup lang="ts">
/**
 * Writing settings dialog mounted on the workbench shell: appearance and live script stats.
 *
 * Appearance writes the global `.dark` theme (light/dark only, never remembered per script); the
 * body character count swaps the edited scene's persisted count for its live draft count.
 */

import Button from '@renderer/components/ui/Button.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { useAppearance } from '@renderer/composables/useAppearance'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptLiveScene } from '@renderer/composables/useScriptLiveScene'
import { useScriptSettingsPanel } from '@renderer/composables/useScriptSettingsPanel'
import { usePreferredDark } from '@vueuse/core'
import { Moon, Sun } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t, locale } = useI18n()
const { mode } = useAppearance()
const prefersDark = usePreferredDark()
const { detail, scriptId } = useScriptDetail()
const open = useScriptSettingsPanel()
const live = computed(() => useScriptLiveScene(scriptId.value).value)

const isDark = computed(() => mode.value === 'dark' || (mode.value === 'auto' && prefersDark.value))

const backgroundModel = computed({
  get: () => (isDark.value ? 'dark' : 'light'),
  set: (value: string | undefined) => {
    if (value === 'light' || value === 'dark') {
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
    </div>

    <template #footer="{ close }">
      <Button variant="secondary" size="sm" @click="close">
        {{ t('script.shell.workspace.done') }}
      </Button>
    </template>
  </Modal>
</template>
