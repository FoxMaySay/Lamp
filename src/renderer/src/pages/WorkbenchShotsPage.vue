<script setup lang="ts">
/**
 * Shot library page: every common shot with its framing schematic and a switch that decides
 * whether it appears in the editor's shot picker (all visible by default).
 */

import ShotDiagram from '@renderer/components/editor/ShotDiagram.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import Switch from '@renderer/components/ui/Switch.vue'
import { useShotLibrary } from '@renderer/composables/useShotLibrary'
import { SHOT_TYPES } from '@shared/types'
import { RotateCcw } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const { visible, visibleShots, setShotVisible, showAllShots } = useShotLibrary()

function toggleLabel(label: string, shown: boolean): string {
  return t(shown ? 'script.shell.shots.toggleOn' : 'script.shell.shots.toggleOff', { name: label })
}
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
      <header class="flex flex-wrap items-end justify-between gap-4">
        <div class="max-w-2xl">
          <div class="flex items-center gap-2.5">
            <span class="h-5 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            <h1 class="font-display text-[26px] leading-tight text-ink">
              {{ t('script.shell.shots.title') }}
            </h1>
          </div>
          <p class="mt-2 text-[13px] leading-6 text-muted">
            {{ t('script.shell.shots.description') }}
          </p>
        </div>
        <div class="flex items-center gap-3">
          <span class="font-mono text-[11.5px] text-muted">
            {{ t('script.shell.shots.visibleCount', { count: visibleShots.length, total: SHOT_TYPES.length }) }}
          </span>
          <Button
            variant="outline"
            size="sm"
            :disabled="visibleShots.length === SHOT_TYPES.length"
            @click="showAllShots"
          >
            <RotateCcw class="size-3.5" :stroke-width="1.8" />
            {{ t('script.shell.shots.showAll') }}
          </Button>
        </div>
      </header>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          v-for="shot in SHOT_TYPES"
          :key="shot"
          :padded="false"
          class="overflow-hidden transition-opacity duration-150"
          :class="visible[shot] ? '' : 'opacity-60'"
        >
          <div class="relative flex aspect-[16/10] items-center justify-center bg-default px-6 py-4 text-ink-soft">
            <ShotDiagram :shot="shot" class="h-full w-full max-w-[15rem]" />
            <span
              v-if="!visible[shot]"
              class="absolute top-2.5 left-2.5 rounded-full bg-fill px-2 py-0.5 text-[10.5px] font-medium text-muted"
            >
              {{ t('script.shell.shots.hidden') }}
            </span>
          </div>
          <div class="flex items-start justify-between gap-3 border-t border-line px-4 py-3">
            <div class="min-w-0">
              <p class="text-[13.5px] font-semibold text-ink">
                {{ t(`script.shots.items.${shot}.label`) }}
              </p>
              <p class="mt-0.5 text-[11.5px] leading-4 text-muted">
                {{ t(`script.shots.items.${shot}.hint`) }}
              </p>
            </div>
            <Switch
              :model-value="visible[shot]"
              :aria-label="toggleLabel(t(`script.shots.items.${shot}.label`), visible[shot])"
              @update:model-value="(value) => setShotVisible(shot, value)"
            />
          </div>
        </Card>
      </div>
    </div>
  </div>
</template>
