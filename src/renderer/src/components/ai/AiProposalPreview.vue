<script setup lang="ts">
/**
 * Block-level preview of what the assistant wants to write into the scene.
 *
 * Nothing reaches the body until the author confirms: the reply is a proposal with the scene and the
 * body revision it was generated against, and main re-checks both when the write happens.
 */

import type { ScriptAiProposal } from '@renderer/types/script-ai'
import Button from '@renderer/components/ui/Button.vue'
import { Check } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  proposal: ScriptAiProposal
  canUndo?: boolean
  canRegenerate?: boolean
}>()

const emit = defineEmits<{
  apply: []
  dismiss: []
  undo: []
  regenerate: []
}>()

const { t } = useI18n()

const modeText = computed(() => props.proposal.mode === 'replace'
  ? t('script.editor.ai.proposal.replace', { count: props.proposal.targetBlockIds.length })
  : t('script.editor.ai.proposal.append'))

const statusNote = computed(() => {
  switch (props.proposal.status) {
    case 'stale': return t('script.editor.ai.proposal.stale')
    case 'undone': return t('script.editor.ai.proposal.undone')
    case 'dismissed': return t('script.editor.ai.proposal.dismissed')
    default: return ''
  }
})
</script>

<template>
  <div class="mt-3 rounded-xl border border-line bg-surface p-2.5">
    <div class="flex items-baseline gap-2 px-0.5">
      <span class="text-[12px] font-semibold tracking-wide text-accent-soft-foreground">
        {{ $t('script.editor.ai.proposal.title') }}
      </span>
      <span class="truncate text-[12px] text-muted">{{ modeText }}</span>
    </div>

    <div class="mt-2 max-h-56 overflow-y-auto rounded-lg border border-line">
      <div
        v-for="block in proposal.blocks"
        :key="block.id"
        class="flex gap-2 border-b border-line px-2 py-1.5 last:border-b-0"
      >
        <span class="w-10 shrink-0 text-[12px] font-semibold text-accent-soft-foreground">
          {{ $t(`script.editor.blockTypes.${block.type}.label`) }}
        </span>
        <span class="min-w-0 flex-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{{ block.text }}</span>
      </div>
    </div>

    <p
      v-if="statusNote"
      class="mt-2 text-[12px] leading-relaxed"
      :class="proposal.status === 'stale' ? 'text-ink-soft' : 'text-muted'"
    >
      {{ statusNote }}
    </p>

    <div class="mt-2 flex items-center gap-1.5">
      <template v-if="proposal.status === 'pending'">
        <Button variant="primary" size="sm" class="h-7 px-2.5 text-[12px]" @click="emit('apply')">
          {{ $t('script.editor.ai.proposal.apply') }}
        </Button>
        <Button variant="ghost" size="sm" class="h-7 px-2.5 text-[12px]" @click="emit('dismiss')">
          {{ $t('script.editor.ai.proposal.dismiss') }}
        </Button>
      </template>
      <template v-else-if="proposal.status === 'applied'">
        <span class="inline-flex items-center gap-1 text-[12px] text-ink-soft">
          <Check class="size-3.5 text-accent-soft-foreground" :stroke-width="1.8" aria-hidden="true" />
          {{ $t('script.editor.ai.proposal.applied') }}
        </span>
        <Button v-if="canUndo" variant="ghost" size="sm" class="ml-auto h-7 px-2.5 text-[12px]" @click="emit('undo')">
          {{ $t('script.editor.ai.proposal.undo') }}
        </Button>
      </template>
      <template v-else-if="proposal.status === 'stale' && canRegenerate">
        <Button variant="ghost" size="sm" class="ml-auto h-7 px-2.5 text-[12px]" @click="emit('regenerate')">
          {{ $t('script.editor.ai.regenerate') }}
        </Button>
      </template>
    </div>
  </div>
</template>
