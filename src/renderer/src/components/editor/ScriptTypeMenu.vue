<script setup lang="ts">
/**
 * Horizontal format bar summoned by Tab: one item per block format with icon, label and hint.
 *
 * Each item has a fixed width so the parent can clamp the popover within the viewport; the parent
 * captures keys before they reach the textarea, and opening upward avoids shifting the body down.
 */

import type { ScriptBlockType } from '@shared/types'
import { SCRIPT_BLOCK_ICONS, scriptBlockHintKey, scriptBlockLabelKey } from '@renderer/utils/script-block-meta'
import { SCRIPT_BLOCK_TYPES } from '@shared/types'
import { useI18n } from 'vue-i18n'
import EditorPopover from './EditorPopover.vue'

const props = defineProps<{
  open: boolean
  x: number
  y: number
  highlighted: number
  currentType: ScriptBlockType | null
  placement: 'above' | 'below'
}>()

const emit = defineEmits<{
  choose: [index: number]
  highlight: [index: number]
}>()

const { t } = useI18n()
const items = SCRIPT_BLOCK_TYPES
</script>

<template>
  <EditorPopover
    :open="props.open"
    :x="props.x"
    :y="props.y"
    :placement="props.placement"
    :menu-label="t('script.editor.typeMenu.ariaLabel')"
  >
    <div class="max-w-[calc(100vw-1.5rem)] overflow-x-auto rounded-lg border border-line bg-surface p-1 shadow-overlay">
      <div class="flex items-center gap-0.5">
        <button
          v-for="(type, index) in items"
          :key="type"
          type="button"
          role="option"
          :aria-selected="index === props.highlighted"
          class="flex w-[5.25rem] shrink-0 cursor-pointer flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left whitespace-nowrap transition-colors"
          :class="index === props.highlighted ? 'bg-accent-soft text-accent-soft-foreground' : 'text-ink-soft hover:bg-fill'"
          @mouseenter="emit('highlight', index)"
          @click="emit('choose', index)"
        >
          <span class="flex w-full items-center justify-between gap-1">
            <component
              :is="SCRIPT_BLOCK_ICONS[type]"
              class="size-3.5 shrink-0"
              :class="index === props.highlighted ? 'text-accent-soft-foreground' : 'text-muted'"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span
              class="font-mono text-[10.5px]"
              :class="index === props.highlighted ? 'text-accent-soft-foreground' : 'text-muted'"
            >
              {{ index + 1 }}
            </span>
          </span>
          <span class="text-[13px] leading-tight font-semibold">
            {{ t(scriptBlockLabelKey(type)) }}
            <span v-if="type === props.currentType" class="text-accent-soft-foreground">·</span>
          </span>
          <span
            class="text-[11px] leading-tight"
            :class="index === props.highlighted ? 'text-accent-soft-foreground opacity-70' : 'text-muted'"
          >
            {{ t(scriptBlockHintKey(type)) }}
          </span>
        </button>
      </div>
    </div>
  </EditorPopover>
</template>
