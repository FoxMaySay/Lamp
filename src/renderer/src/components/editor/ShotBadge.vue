<script setup lang="ts">
/**
 * Shot badge inside the script body: a light-yellow rounded label whose height matches one text
 * line, showing only the shot name; hovering above it previews the framing schematic.
 */

import type { ShotType } from '@shared/types'
import ShotDiagram from '@renderer/components/editor/ShotDiagram.vue'
import { TooltipArrow, TooltipContent, TooltipPortal, TooltipRoot, TooltipTrigger } from 'reka-ui'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  shot: ShotType
}>()

const emit = defineEmits<{
  pick: []
}>()

const { t } = useI18n()
</script>

<template>
  <TooltipRoot :delay-duration="120">
    <TooltipTrigger as-child>
      <button
        type="button"
        class="inline-flex h-[1.9em] shrink-0 cursor-pointer items-center rounded-md border border-accent-line/60 bg-accent-soft/55 px-2 text-[0.9rem] leading-none font-medium tracking-normal text-accent-soft-foreground transition-colors hover:border-accent hover:bg-accent/60 hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :aria-label="t('script.editor.shot.change', { name: t(`script.shots.items.${props.shot}.label`) })"
        @click="emit('pick')"
      >
        {{ t(`script.shots.items.${props.shot}.label`) }}
      </button>
    </TooltipTrigger>

    <TooltipPortal>
      <TooltipContent
        side="top"
        :side-offset="6"
        class="z-50 w-44 rounded-xl border border-line bg-overlay p-2.5 shadow-overlay data-[state=delayed-open]:animate-fade-in data-[state=instant-open]:animate-fade-in"
      >
        <div class="flex aspect-[4/3] items-center justify-center rounded-lg bg-default px-3 py-2 text-ink-soft">
          <ShotDiagram :shot="props.shot" class="h-full w-full" />
        </div>
        <p class="mt-2 text-[12.5px] leading-4 font-semibold text-ink">
          {{ t(`script.shots.items.${props.shot}.label`) }}
        </p>
        <p class="mt-0.5 text-[11px] leading-4 text-muted">
          {{ t(`script.shots.items.${props.shot}.hint`) }}
        </p>
        <TooltipArrow class="fill-overlay" :width="10" :height="5" />
      </TooltipContent>
    </TooltipPortal>
  </TooltipRoot>
</template>
