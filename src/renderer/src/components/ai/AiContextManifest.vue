<script setup lang="ts">
/**
 * Per-turn context manifest popover: what the model actually received for this turn — scene,
 * selection count, `@` references, truncation summary and the token breakdown per layer.
 */

import type { ScriptAiContextDto } from '@shared/types'
import { ListTree } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  context?: ScriptAiContextDto
}>()

const { t } = useI18n()

const tokens = computed(() => props.context?.tokens)
const refs = computed(() => props.context?.refs ?? [])
const selectionCount = computed(() => props.context?.selectionBlockIds?.length ?? 0)

const tokenRows = computed(() => {
  const value = tokens.value
  if (!value)
    return []
  return [
    {
      key: 'system',
      label: t('script.editor.ai.contextManifest.tokens.system'),
      value: value.system,
    },
    {
      key: 'memory',
      label: t('script.editor.ai.contextManifest.tokens.memory'),
      value: value.memory,
    },
    {
      key: 'context',
      label: t('script.editor.ai.contextManifest.tokens.context'),
      value: value.context,
    },
    {
      key: 'history',
      label: t('script.editor.ai.contextManifest.tokens.history'),
      value: value.history,
    },
    {
      key: 'skills',
      label: t('script.editor.ai.contextManifest.tokens.skills'),
      value: value.skills,
    },
  ]
})

const totalPercent = computed(() => {
  const value = tokens.value
  if (!value || value.window <= 0)
    return 0
  return Math.round((value.total / value.window) * 100)
})

function formatTokens(value: number): string {
  if (value >= 1000)
    return `${(value / 1000).toFixed(1).replace(/\.0$/u, '')}k`
  return String(value)
}
</script>

<template>
  <PopoverRoot v-if="props.context">
    <PopoverTrigger as-child>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-ink-soft"
        :aria-label="$t('script.editor.ai.contextManifest.trigger')"
        :title="$t('script.editor.ai.contextManifest.trigger')"
      >
        <ListTree class="size-3" :stroke-width="1.8" aria-hidden="true" />
        <span v-if="tokens">{{ formatTokens(tokens.total) }}</span>
        <span v-else>{{ $t('script.editor.ai.contextManifest.trigger') }}</span>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        side="top"
        align="end"
        :side-offset="6"
        class="z-50 w-72 rounded-xl border border-line bg-overlay p-3 text-[12px] text-ink shadow-overlay"
      >
        <p class="text-[12px] font-semibold text-ink">
          {{ $t('script.editor.ai.contextManifest.title') }}
        </p>

        <dl class="mt-2 grid gap-1.5">
          <div class="flex items-start gap-2">
            <dt class="w-16 shrink-0 text-muted">
              {{ $t('script.editor.ai.contextManifest.scene') }}
            </dt>
            <dd class="min-w-0 flex-1 truncate text-ink-soft">
              {{ props.context?.sceneTitle || $t('script.editor.ai.contextManifest.unknownScene') }}
            </dd>
          </div>
          <div class="flex items-start gap-2">
            <dt class="w-16 shrink-0 text-muted">
              {{ $t('script.editor.ai.contextManifest.selection') }}
            </dt>
            <dd class="min-w-0 flex-1 text-ink-soft">
              {{ $t('script.editor.ai.contextManifest.selectionValue', { count: selectionCount }) }}
            </dd>
          </div>
          <div v-if="refs.length > 0" class="flex items-start gap-2">
            <dt class="w-16 shrink-0 text-muted">
              {{ $t('script.editor.ai.contextManifest.refs') }}
            </dt>
            <dd class="flex min-w-0 flex-1 flex-wrap gap-1">
              <span
                v-for="ref in refs"
                :key="`${ref.kind}:${ref.id}`"
                class="max-w-full truncate rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[11.5px] font-medium text-ink-soft"
              >
                @{{ ref.label || ref.id }}
              </span>
            </dd>
          </div>
          <div v-if="props.context?.truncated" class="flex items-start gap-2">
            <dt class="w-16 shrink-0 text-muted">
              {{ $t('script.editor.ai.contextManifest.truncatedLabel') }}
            </dt>
            <dd class="min-w-0 flex-1 text-warning-soft-foreground">
              {{ $t('script.editor.ai.contextManifest.truncatedValue', { count: props.context?.omittedBlocks ?? 0 }) }}
            </dd>
          </div>
        </dl>

        <div v-if="tokens" class="mt-3 border-t border-line pt-2">
          <div class="flex items-baseline justify-between">
            <p class="font-medium text-ink-soft">
              {{ $t('script.editor.ai.contextManifest.tokensTitle') }}
            </p>
            <span class="text-muted">
              {{ $t('script.editor.ai.contextManifest.percent', { percent: totalPercent }) }}
            </span>
          </div>
          <dl class="mt-1.5 grid gap-1">
            <div v-for="row in tokenRows" :key="row.key" class="flex items-center justify-between gap-2">
              <dt class="text-muted">
                {{ row.label }}
              </dt>
              <dd class="font-mono text-[11.5px] text-ink-soft">
                {{ formatTokens(row.value) }}
              </dd>
            </div>
          </dl>
          <div class="mt-2 flex items-center justify-between gap-2 border-t border-line pt-1.5">
            <span class="font-medium text-ink">
              {{ $t('script.editor.ai.contextManifest.tokens.total') }}
            </span>
            <span class="font-mono text-[11.5px] text-ink-soft">
              {{ formatTokens(tokens.total) }} / {{ formatTokens(tokens.window) }}
            </span>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
