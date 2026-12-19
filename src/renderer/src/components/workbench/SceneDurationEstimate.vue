<script setup lang="ts">
/**
 * Estimated reading and video duration pair for one scene, shared by the scene board, scenes page
 * and writing-page footer.
 */

import { splitDuration } from '@renderer/lib/format'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  readingSeconds: number
  videoSeconds: number
}>()

const { t } = useI18n()

function durationLabel(seconds: number): string {
  const parts = splitDuration(seconds)
  return parts.minutes > 0
    ? t('script.editor.duration.minutesSeconds', parts)
    : t('script.editor.duration.seconds', { seconds: parts.seconds })
}

const reading = computed(() => durationLabel(props.readingSeconds))
const video = computed(() => durationLabel(props.videoSeconds))
</script>

<template>
  <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
    <span>{{ t('script.editor.duration.reading') }} {{ reading }}</span>
    <span aria-hidden="true">·</span>
    <span>{{ t('script.editor.duration.video') }} {{ video }}</span>
  </span>
</template>
