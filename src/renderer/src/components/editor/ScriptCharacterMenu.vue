<script setup lang="ts">
/**
 * Character dropdown for a speaker line: chooses who is written on this line from the roster.
 *
 * Entries include names that do not have a character card yet, sorted by dialogue count; the
 * highlighted index comes from the parent so keyboard and pointer share one list.
 */

import type { ScriptCharacterRosterEntry } from '@shared/types'
import { UserRound, UserRoundPlus } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import EditorOptionRow from './EditorOptionRow.vue'
import EditorPopover from './EditorPopover.vue'

const props = defineProps<{
  open: boolean
  x: number
  y: number
  placement: 'above' | 'below'
  entries: ScriptCharacterRosterEntry[]
  highlighted: number
  query: string
}>()

const emit = defineEmits<{
  choose: [index: number]
  highlight: [index: number]
}>()

const { t } = useI18n()

const freeform = computed(() => Boolean(props.query) && !props.entries.some(entry => entry.name === props.query))
const total = computed(() => props.entries.length + (freeform.value ? 1 : 0))

const list = ref<HTMLElement | null>(null)

watch(() => [props.open, props.highlighted], async () => {
  if (!props.open) {
    return
  }
  await nextTick()
  const box = list.value
  const option = box?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
  if (!box || !option) {
    return
  }
  const boxRect = box.getBoundingClientRect()
  const optionRect = option.getBoundingClientRect()
  if (optionRect.top < boxRect.top) {
    box.scrollTop -= boxRect.top - optionRect.top
  }
  else if (optionRect.bottom > boxRect.bottom) {
    box.scrollTop += optionRect.bottom - boxRect.bottom
  }
})
</script>

<template>
  <EditorPopover
    :open="props.open"
    :x="props.x"
    :y="props.y"
    :placement="props.placement"
    :menu-label="t('script.editor.characterMenu.ariaLabel')"
  >
    <div class="w-72 rounded-xl border border-line bg-surface p-1.5 shadow-overlay">
      <p class="px-2 pt-1 pb-1 text-[11.5px] text-muted">
        {{ t('script.editor.characterMenu.sortHint') }}
      </p>

      <p v-if="total === 0" class="px-2 py-2 text-[13px] leading-relaxed text-muted">
        {{ t('script.editor.characterMenu.empty') }}
      </p>

      <ul v-else ref="list" class="max-h-72 overflow-y-auto">
        <li v-for="(entry, index) in props.entries" :key="entry.name">
          <EditorOptionRow
            :selected="index === props.highlighted"
            :icon="UserRound"
            :label="entry.name"
            :meta="t('script.editor.characterMenu.dialogueCount', { count: entry.dialogueCount })"
            @highlight="emit('highlight', index)"
            @choose="emit('choose', index)"
          />
        </li>

        <li v-if="freeform">
          <EditorOptionRow
            :selected="props.highlighted === props.entries.length"
            :icon="UserRoundPlus"
            :icon-accent="true"
            :label="t('script.editor.characterMenu.useAsIs', { name: props.query })"
            @highlight="emit('highlight', props.entries.length)"
            @choose="emit('choose', props.entries.length)"
          />
        </li>
      </ul>

      <p class="px-2 pt-1 pb-0.5 text-[11.5px] text-muted">
        {{ t('script.editor.characterMenu.keyboardHint') }}
      </p>
    </div>
  </EditorPopover>
</template>
