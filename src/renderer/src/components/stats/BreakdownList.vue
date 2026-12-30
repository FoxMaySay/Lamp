<script setup lang="ts">
/**
 * Statistics breakdown card: a titled list of labeled counts with proportional progress bars.
 */

import type { BreakdownRow } from '@renderer/lib/stats'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  title: string
  meta?: string
  rows: BreakdownRow[]
}>()

const { locale } = useI18n()
const numberFormatter = computed(() => new Intl.NumberFormat(locale.value === 'zh'
  ? 'zh-CN'
  : 'en-US'))
</script>

<template>
  <section class="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-soft">
    <header class="flex items-baseline justify-between gap-3">
      <h2 class="text-[16px] font-semibold text-ink">
        {{ title }}
      </h2>
      <span v-if="meta" class="shrink-0 text-[12.5px] text-muted">{{ meta }}</span>
    </header>

    <ul class="flex flex-col gap-3.5">
      <li v-for="row in rows" :key="row.key" class="flex flex-col gap-1.5">
        <div class="flex items-center gap-2">
          <component
            :is="row.icon"
            v-if="row.icon"
            class="size-4 shrink-0"
            :class="row.iconClass"
            :stroke-width="1.8"
          />
          <span class="min-w-0 flex-1 truncate text-[13px] text-ink-soft">{{ row.label }}</span>
          <span class="shrink-0 text-[13px] font-medium tabular-nums text-ink">
            {{ numberFormatter.format(row.count) }}
          </span>
          <span class="w-9 shrink-0 text-right text-[12.5px] tabular-nums text-muted">
            {{ row.percent }}%
          </span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-sm bg-surface-2">
          <div
            class="h-full rounded-sm"
            :class="row.barClass"
            :style="{ width: `${row.percent}%` }"
          />
        </div>
      </li>
    </ul>
  </section>
</template>
