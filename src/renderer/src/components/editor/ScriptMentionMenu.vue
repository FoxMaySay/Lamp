<script setup lang="ts">
/**
 * Character-link popover summoned by typing @.
 *
 * Candidates merge the roster with unlinked speaker names already written in the body; the
 * highlighted index is owned by the parent and shared between keyboard and pointer selection.
 */

import type { ScriptCharacterRosterEntry } from '@shared/types'
import { UserRound, UserRoundPlus } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import EditorOptionRow from './EditorOptionRow.vue'
import EditorPopover from './EditorPopover.vue'

const props = defineProps<{
  open: boolean
  x: number
  y: number
  characters: ScriptCharacterRosterEntry[]
  createName: string
  highlighted: number
}>()

const emit = defineEmits<{
  choose: [index: number]
  highlight: [index: number]
}>()

const { t } = useI18n()
const total = computed(() => props.characters.length + (props.createName ? 1 : 0))
</script>

<template>
  <EditorPopover
    :open="props.open"
    :x="props.x"
    :y="props.y"
    placement="below"
    :menu-label="t('script.editor.mentionMenu.ariaLabel')"
  >
    <div class="w-64 rounded-xl border border-line bg-surface p-1.5 shadow-overlay">
      <p class="px-2 pt-1 pb-1 text-[11.5px] text-muted">
        {{ t('script.editor.mentionMenu.title') }}
      </p>

      <p v-if="total === 0" class="px-2 py-2 text-[13px] leading-relaxed text-muted">
        {{ t('script.editor.mentionMenu.empty') }}
      </p>

      <ul v-else class="max-h-64 overflow-y-auto">
        <li v-for="(character, index) in props.characters" :key="character.name">
          <EditorOptionRow
            :selected="index === props.highlighted"
            :icon="UserRound"
            :label="character.name"
            :meta="t('script.editor.mentionMenu.dialogueCount', { count: character.dialogueCount })"
            @highlight="emit('highlight', index)"
            @choose="emit('choose', index)"
          />
        </li>

        <li v-if="props.createName">
          <EditorOptionRow
            :selected="props.highlighted === props.characters.length"
            :icon="UserRoundPlus"
            :icon-accent="true"
            :label="t('script.editor.mentionMenu.createCharacter', { name: props.createName })"
            @highlight="emit('highlight', props.characters.length)"
            @choose="emit('choose', props.characters.length)"
          />
        </li>
      </ul>

      <p class="px-2 pt-1 pb-0.5 text-[11.5px] text-muted">
        {{ t('script.editor.mentionMenu.keyboardHint') }}
      </p>
    </div>
  </EditorPopover>
</template>
