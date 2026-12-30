<script setup lang="ts">
/**
 * Yearly activity heatmap: Monday-first weeks of completed-task counts with month labels, weekday
 * labels, summary figures, a level legend and a single floating tooltip that follows hovered cells.
 */

import type { ActivityCell, ActivityDay, ActivityHeatmap } from '@shared/utils/stats'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  heatmap: ActivityHeatmap
}>()

const { t, locale } = useI18n()

/** Static class list so Tailwind keeps every heat level; cells are square and stretch with the card. */
const HEAT_CLASS = [
  'bg-heat-0',
  'bg-heat-1',
  'bg-heat-2',
  'bg-heat-3',
  'bg-heat-4',
] as const
const WEEKDAY_COLUMN = 30
const CELL_GAP = 3
const MIN_CELL_SIZE = 10

const localeTag = computed(() => locale.value === 'zh'
  ? 'zh-CN'
  : 'en-US')
const monthFormatter = computed(() => new Intl.DateTimeFormat(localeTag.value, {
  month: 'short',
  timeZone: 'UTC',
}))
const dayFormatter = computed(() => new Intl.DateTimeFormat(localeTag.value, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  weekday: 'short',
  timeZone: 'UTC',
}))
const weekdayLabels = computed(() => {
  const formatter = new Intl.DateTimeFormat(localeTag.value, {
    weekday: 'short',
    timeZone: 'UTC',
  })
  return [
    0,
    2,
    4,
  ].map(offset => formatter.format(new Date(Date.UTC(2024, 0, 1 + offset))))
})

const flatDays = computed<ActivityDay[]>(() => props.heatmap.weeks.flat())
const chartMinWidth = computed(() => {
  const weeks = props.heatmap.weeks.length
  return WEEKDAY_COLUMN + CELL_GAP + weeks * MIN_CELL_SIZE + (weeks - 1) * CELL_GAP
})
const summary = computed(() => t('app.stats.heatmap.summary', {
  completed: props.heatmap.total,
  active: props.heatmap.activeDays,
  streak: props.heatmap.longestStreak,
}))
const ariaLabel = computed(() => t('app.stats.heatmap.ariaLabel', {
  year: props.heatmap.year,
  summary: summary.value,
}))

function formatMonth(month: number): string {
  return monthFormatter.value.format(new Date(Date.UTC(props.heatmap.year, month - 1, 1)))
}

function formatDay(dateKey: string): string {
  return dayFormatter.value.format(new Date(`${dateKey}T00:00:00.000Z`))
}

const chartRef = ref<HTMLElement | null>(null)
const tooltip = ref<{ text: string, left: number, top: number } | null>(null)

function showTooltip(day: ActivityCell, event: MouseEvent): void {
  const container = chartRef.value
  const target = event.currentTarget
  if (!container || !(target instanceof HTMLElement)) {
    return
  }
  const containerRect = container.getBoundingClientRect()
  const cellRect = target.getBoundingClientRect()
  const margin = Math.min(112, containerRect.width / 2)
  const left = Math.min(
    Math.max(cellRect.left - containerRect.left + cellRect.width / 2, margin),
    containerRect.width - margin,
  )
  tooltip.value = {
    text: day.count === 0
      ? t('app.stats.heatmap.dayEmpty', {
          date: formatDay(day.date),
        })
      : t('app.stats.heatmap.dayWithCount', {
          date: formatDay(day.date),
          count: day.count,
        }),
    left,
    top: cellRect.top - containerRect.top - 6,
  }
}

function hideTooltip(): void {
  tooltip.value = null
}
</script>

<template>
  <section class="flex flex-col rounded-card border border-line bg-surface p-5 shadow-soft">
    <header class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
      <h2 class="text-[16px] font-semibold text-ink">
        {{ t('app.stats.heatmap.title') }}
      </h2>
      <span class="text-[13px] font-medium tabular-nums text-muted">{{ heatmap.year }}</span>
      <p class="ml-auto text-[12.5px] tabular-nums text-muted">
        {{ summary }}
      </p>
    </header>

    <div ref="chartRef" class="relative mt-4">
      <div class="overflow-x-auto pb-1" @scroll="hideTooltip">
        <div class="flex w-full flex-col gap-1" :style="{ minWidth: `${chartMinWidth}px` }">
          <div
            class="grid grid-cols-[30px_minmax(0,1fr)] gap-x-[3px]"
            aria-hidden="true"
          >
            <div />
            <div class="relative h-4">
              <span
                v-for="label in heatmap.months"
                :key="label.month"
                class="absolute top-0 text-[12px] leading-4 text-muted"
                :style="{ left: `${(label.weekIndex / heatmap.weeks.length) * 100}%` }"
              >
                {{ formatMonth(label.month) }}
              </span>
            </div>
          </div>

          <div
            class="grid gap-[3px]"
            :style="{
              gridTemplateColumns: `30px repeat(${heatmap.weeks.length}, minmax(0, 1fr))`,
              gridTemplateRows: 'repeat(7, auto)',
              gridAutoFlow: 'column',
            }"
            role="img"
            :aria-label="ariaLabel"
            @mouseleave="hideTooltip"
          >
            <template v-for="row in 7" :key="`weekday-${row}`">
              <span
                class="self-center text-right text-[11px] leading-none text-muted"
                aria-hidden="true"
              >
                {{ row % 2 === 1 && row <= 5 ? weekdayLabels[(row - 1) / 2] : '' }}
              </span>
            </template>

            <template v-for="(day, index) in flatDays" :key="index">
              <div
                v-if="day"
                class="aspect-square w-full rounded-[2px]"
                :class="[
                  HEAT_CLASS[day.level],
                  day.isToday ? 'ring-1 ring-line-strong ring-offset-1 ring-offset-surface' : '',
                ]"
                aria-hidden="true"
                @mouseenter="showTooltip(day, $event)"
              />
              <div v-else class="aspect-square w-full" aria-hidden="true" />
            </template>
          </div>
        </div>
      </div>

      <div
        v-if="tooltip"
        role="tooltip"
        class="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-overlay px-2.5 py-1.5 text-[13px] leading-5 text-ink shadow-overlay"
        :style="{ left: `${tooltip.left}px`, top: `${tooltip.top}px` }"
      >
        {{ tooltip.text }}
      </div>
    </div>

    <footer class="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p class="text-[12.5px] text-muted">
        {{ t('app.stats.heatmap.legendHint') }}
      </p>
      <div class="flex items-center gap-1.5 text-[12px] text-muted">
        <span>{{ t('app.stats.heatmap.less') }}</span>
        <span
          v-for="(cellClass, index) in HEAT_CLASS"
          :key="index"
          class="size-2.5 rounded-[2px]"
          :class="cellClass"
          aria-hidden="true"
        />
        <span>{{ t('app.stats.heatmap.more') }}</span>
      </div>
    </footer>
  </section>
</template>
