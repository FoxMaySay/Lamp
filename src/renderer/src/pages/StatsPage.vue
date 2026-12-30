<script setup lang="ts">
/**
 * Statistics page: overview counters, yearly completion heatmap and task breakdowns by status,
 * priority and due date.
 *
 * All figures derive from the active tasks, notes and projects loaded on mount, so soft-deleted
 * tasks and removed notes are excluded.
 */

import type { BreakdownRow } from '@renderer/lib/stats'
import PageHeader from '@renderer/components/layout/PageHeader.vue'
import ActivityHeatmap from '@renderer/components/stats/ActivityHeatmap.vue'
import BreakdownList from '@renderer/components/stats/BreakdownList.vue'
import StatCard from '@renderer/components/stats/StatCard.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import { useStats } from '@renderer/composables/useStats'
import {
  DUE_BUCKET_META,
  DUE_BUCKET_ORDER,
  PRIORITY_BAR_CLASS,
  STATUS_BAR_CLASS,
} from '@renderer/lib/stats'
import {
  TASK_PRIORITY_KEYS,
  TASK_PRIORITY_MENU_ORDER,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from '@renderer/lib/tasks'
import { TASK_STATUSES } from '@shared/types'
import { toLocalDateKey } from '@shared/utils/date'
import { buildActivityHeatmap, buildTaskStats } from '@shared/utils/stats'
import { useIntervalFn } from '@vueuse/core'
import { CircleCheck, Lightbulb, ListTodo, Star } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t, locale } = useI18n()
const { tasks, notes, projectCount, loading, error, load } = useStats()

const todayKey = ref(toLocalDateKey(new Date()))
useIntervalFn(() => {
  todayKey.value = toLocalDateKey(new Date())
}, 60_000)

const year = computed(() => Number(todayKey.value.slice(0, 4)))
const stats = computed(() => buildTaskStats(tasks.value, todayKey.value))
const heatmap = computed(() => buildActivityHeatmap(tasks.value, year.value, todayKey.value))
const pinnedNotes = computed(() => notes.value.filter(note => note.pinned).length)

const numberFormatter = computed(() => new Intl.NumberFormat(locale.value === 'zh'
  ? 'zh-CN'
  : 'en-US'))

function formatCount(value: number): string {
  return numberFormatter.value.format(value)
}

function percentOf(count: number, total: number): number {
  return total === 0
    ? 0
    : Math.round((count / total) * 100)
}

const statusRows = computed<BreakdownRow[]>(() => TASK_STATUSES.map((status) => {
  const count = stats.value.byStatus[status]
  const meta = TASK_STATUS_META[status]
  return {
    key: status,
    label: t(`app.tasks.status.${status}`),
    count,
    percent: percentOf(count, stats.value.total),
    barClass: STATUS_BAR_CLASS[status],
    icon: meta.icon,
    iconClass: meta.className,
  }
}))

const priorityRows = computed<BreakdownRow[]>(() => TASK_PRIORITY_MENU_ORDER.map((priority) => {
  const count = stats.value.byPriority[priority]
  const meta = TASK_PRIORITY_META[priority]
  return {
    key: String(priority),
    label: t(`app.tasks.priority.${TASK_PRIORITY_KEYS[priority]}`),
    count,
    percent: percentOf(count, stats.value.total),
    barClass: PRIORITY_BAR_CLASS[priority],
    icon: meta.icon,
    iconClass: meta.className,
  }
}))

const dueRows = computed<BreakdownRow[]>(() => DUE_BUCKET_ORDER.map((bucket) => {
  const count = stats.value.byDue[bucket]
  const meta = DUE_BUCKET_META[bucket]
  return {
    key: bucket,
    label: t(`app.stats.due.buckets.${bucket}`),
    count,
    percent: percentOf(count, stats.value.open),
    barClass: meta.barClass,
    icon: meta.icon,
    iconClass: meta.iconClass,
  }
}))

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="h-full min-h-0 overflow-hidden">
    <div class="mx-auto flex h-full min-h-0 w-full max-w-[1100px] flex-col gap-5 px-8 py-6">
      <PageHeader :title="t('app.pages.stats')" />

      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <div
          v-if="loading && tasks.length === 0 && notes.length === 0"
          class="py-10 text-center text-[13px] text-muted"
        >
          {{ t('app.common.loading') }}
        </div>

        <Alert v-else-if="error" tone="error" :title="t('app.stats.loadError')">
          <Button variant="outline" size="sm" class="mt-3" @click="load">
            {{ t('app.stats.retry') }}
          </Button>
        </Alert>

        <div v-else class="flex flex-col gap-4 pb-1">
          <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              :icon="ListTodo"
              :label="t('app.stats.cards.tasks')"
              :value="formatCount(stats.total)"
              :hint="t('app.stats.cards.tasksHint', {
                open: stats.open,
                projects: projectCount,
              })"
            />
            <StatCard
              :icon="CircleCheck"
              tone="success"
              :label="t('app.stats.cards.done')"
              :value="formatCount(stats.done)"
              :hint="t('app.stats.cards.doneHint', { rate: stats.doneRate })"
            />
            <StatCard
              :icon="Star"
              tone="accent"
              :label="t('app.stats.cards.starred')"
              :value="formatCount(stats.starred)"
              :hint="t('app.stats.cards.starredHint', { urgent: stats.urgent })"
            />
            <StatCard
              :icon="Lightbulb"
              :label="t('app.stats.cards.notes')"
              :value="formatCount(notes.length)"
              :hint="t('app.stats.cards.notesHint', { pinned: pinnedNotes })"
            />
          </div>

          <ActivityHeatmap :heatmap="heatmap" />

          <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <BreakdownList
              :title="t('app.stats.status.title')"
              :meta="t('app.stats.status.total', { count: stats.total })"
              :rows="statusRows"
            />
            <BreakdownList
              :title="t('app.stats.priority.title')"
              :rows="priorityRows"
            />
            <BreakdownList
              :title="t('app.stats.due.title')"
              :meta="t('app.stats.due.hint')"
              :rows="dueRows"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
