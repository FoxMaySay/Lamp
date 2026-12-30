<script setup lang="ts">
/**
 * Shared task due-date popover: quick presets plus a localized month calendar.
 *
 * The in-app calendar replaces the native date input so date picking follows the app's UI and never
 * opens an OS-level popup. Grid cells derive from UTC date keys because a due date is a local
 * calendar day without a time.
 */

import Button from '@renderer/components/ui/Button.vue'
import { shiftDateKey } from '@shared/utils/date'
import { ChevronLeft, ChevronRight, X } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  dueDate: string | null
  todayKey: string
}>()

const emit = defineEmits<{ select: [value: string | null] }>()

const { t, locale } = useI18n()

const DAY_MS = 86_400_000
const DAYS_IN_WEEK = 7
const WEEKS_IN_GRID = 6

interface CalendarDay {
  key: string
  day: number
  inMonth: boolean
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function toMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7)
}

function monthStart(month: string): Date {
  return new Date(`${month}-01T00:00:00.000Z`)
}

function shiftMonth(month: string, delta: number): string {
  const date = monthStart(month)
  date.setUTCMonth(date.getUTCMonth() + delta)
  return toMonthKey(toDateKey(date))
}

function buildMonth(month: string): CalendarDay[] {
  const first = monthStart(month)
  // Monday-first grid: the UTC weekday 0 (Sunday) becomes column 6.
  const offset = (first.getUTCDay() + 6) % 7
  const start = new Date(first)
  start.setUTCDate(1 - offset)
  return Array.from({ length: WEEKS_IN_GRID * DAYS_IN_WEEK }, (_, index) => {
    const date = new Date(start.getTime() + index * DAY_MS)
    return {
      key: toDateKey(date),
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === first.getUTCMonth(),
    }
  })
}

const open = ref(false)
const cursor = ref(toMonthKey(props.dueDate ?? props.todayKey))

watch(open, (value) => {
  if (value) {
    cursor.value = toMonthKey(props.dueDate ?? props.todayKey)
  }
})

const days = computed(() => buildMonth(cursor.value))

const monthLabel = computed(() =>
  new Intl.DateTimeFormat(locale.value, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(monthStart(cursor.value)))

const weekdayLabels = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value, {
    weekday: 'narrow',
    timeZone: 'UTC',
  })
  // 2024-01-01 was a Monday, matching the first grid column.
  return Array.from(
    { length: DAYS_IN_WEEK },
    (_, index) => formatter.format(new Date(Date.UTC(2024, 0, 1) + index * DAY_MS)),
  )
})

const quickOptions = computed(() => [
  {
    key: 'today',
    label: t('app.tasks.due.today'),
    value: props.todayKey,
  },
  {
    key: 'tomorrow',
    label: t('app.tasks.due.tomorrow'),
    value: shiftDateKey(props.todayKey, 1),
  },
  {
    key: 'nextWeek',
    label: t('app.tasks.due.nextWeek'),
    value: shiftDateKey(props.todayKey, 7),
  },
])

function dayAria(key: string): string {
  const label = new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'full',
    timeZone: 'UTC',
  }).format(new Date(`${key}T00:00:00.000Z`))
  return t('app.tasks.due.dayAria', { date: label })
}

function dayClass(day: CalendarDay): string[] {
  if (day.key === props.dueDate) {
    return ['bg-accent font-medium text-accent-ink hover:bg-accent-hover']
  }
  if (day.key === props.todayKey) {
    return ['bg-surface-2 font-medium text-ink hover:bg-fill']
  }
  return [
    day.inMonth ? 'text-ink-soft' : 'text-muted/40',
    'hover:bg-fill',
  ]
}

function select(value: string | null): void {
  open.value = false
  if (value !== props.dueDate) {
    emit('select', value)
  }
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <slot />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="end"
        :side-offset="6"
        class="z-50 w-60 rounded-lg bg-surface p-1.5 shadow-overlay"
      >
        <Button
          v-for="option in quickOptions"
          :key="option.key"
          variant="ghost"
          size="sm"
          class="w-full justify-between rounded-md px-2 text-ink-soft"
          @click="select(option.value)"
        >
          <span>{{ option.label }}</span>
          <span class="text-[11px] text-muted">{{ option.value }}</span>
        </Button>

        <div class="my-1.5 border-t border-line" />

        <div class="flex items-center justify-between px-0.5">
          <button
            type="button"
            class="grid size-6 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill hover:text-ink"
            :aria-label="t('app.tasks.due.prevMonth')"
            @click="cursor = shiftMonth(cursor, -1)"
          >
            <ChevronLeft class="size-3.5" :stroke-width="1.8" />
          </button>
          <span class="text-[12px] font-medium text-ink">{{ monthLabel }}</span>
          <button
            type="button"
            class="grid size-6 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill hover:text-ink"
            :aria-label="t('app.tasks.due.nextMonth')"
            @click="cursor = shiftMonth(cursor, 1)"
          >
            <ChevronRight class="size-3.5" :stroke-width="1.8" />
          </button>
        </div>

        <div class="mt-1 grid grid-cols-7">
          <span
            v-for="(label, index) in weekdayLabels"
            :key="index"
            class="grid h-6 place-items-center text-[10.5px] text-muted"
          >
            {{ label }}
          </span>
        </div>

        <div class="grid grid-cols-7">
          <button
            v-for="day in days"
            :key="day.key"
            type="button"
            class="grid size-8 cursor-pointer place-items-center rounded-md text-[12px] transition-colors outline-none"
            :class="dayClass(day)"
            :aria-label="dayAria(day.key)"
            @click="select(day.key)"
          >
            {{ day.day }}
          </button>
        </div>

        <Button
          v-if="props.dueDate"
          variant="ghost"
          size="sm"
          class="mt-1.5 w-full justify-center rounded-md px-2 text-muted"
          @click="select(null)"
        >
          <X class="size-3.5" :stroke-width="1.8" />
          {{ t('app.tasks.due.clear') }}
        </Button>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
