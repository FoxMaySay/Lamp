<script setup lang="ts">
/**
 * Conversation separator for a context compaction checkpoint: shows token savings and expands
 * the stored summary; original messages stay above it and remain readable.
 */

import type { ScriptAiCompaction } from '@renderer/types/script-ai'
import { formatCompactTokens } from '@renderer/lib/format'
import { ChevronDown, Minimize2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  compaction: ScriptAiCompaction
}>()

const { t } = useI18n()
const expanded = ref(false)

const tokenLabel = computed(() => t('script.editor.ai.compaction.tokens', {
  before: formatCompactTokens(props.compaction.tokensBefore),
  after: formatCompactTokens(props.compaction.tokensAfter),
}))
</script>

<template>
  <div class="my-4 flex flex-col">
    <div class="flex items-center gap-2">
      <span class="h-px flex-1 bg-line" aria-hidden="true" />
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11.5px] font-medium text-muted transition-colors hover:border-line-strong hover:text-ink-soft"
        :aria-expanded="expanded"
        :aria-label="$t('script.editor.ai.compaction.dividerAria')"
        @click="expanded = !expanded"
      >
        <Minimize2 class="size-3 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('script.editor.ai.compaction.divider') }}</span>
        <span class="text-[11px] text-muted">· {{ tokenLabel }}</span>
        <ChevronDown
          class="size-3 shrink-0 transition-transform"
          :class="expanded ? 'rotate-180' : ''"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </button>
      <span class="h-px flex-1 bg-line" aria-hidden="true" />
    </div>

    <div
      v-if="expanded"
      class="mt-2 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft"
    >
      <p v-if="compaction.instructions" class="mb-2 text-muted">
        {{ $t('script.editor.ai.compaction.instructions', { text: compaction.instructions }) }}
      </p>
      <p class="whitespace-pre-wrap break-words">
        {{ compaction.summary }}
      </p>
    </div>
  </div>
</template>
