/**
 * Presentation metadata for the statistics page: bar tones and icons for status, priority and
 * due-date breakdown rows. Tones come from design tokens only.
 */

import type { TaskPriority, TaskStatus } from '@shared/types'
import type { TaskDueBucket } from '@shared/utils/stats'
import type { Component } from 'vue'
import { CalendarClock, CalendarDays, CircleAlert, CircleSlash, Clock } from 'lucide-vue-next'

export interface BreakdownRow {
  key: string
  label: string
  count: number
  percent: number
  barClass: string
  icon?: Component
  iconClass?: string
}

export const STATUS_BAR_CLASS: Record<TaskStatus, string> = {
  todo: 'bg-line-strong',
  in_progress: 'bg-warning',
  done: 'bg-success',
  canceled: 'bg-muted',
}

export const PRIORITY_BAR_CLASS: Record<TaskPriority, string> = {
  4: 'bg-danger',
  3: 'bg-warning',
  2: 'bg-accent',
  1: 'bg-muted',
  0: 'bg-line-strong',
}

export const DUE_BUCKET_ORDER: TaskDueBucket[] = [
  'overdue',
  'today',
  'upcoming',
  'later',
  'none',
]

export const DUE_BUCKET_META: Record<TaskDueBucket, {
  icon: Component
  iconClass: string
  barClass: string
}> = {
  overdue: { icon: CircleAlert, iconClass: 'text-danger', barClass: 'bg-danger' },
  today: { icon: Clock, iconClass: 'text-warning', barClass: 'bg-warning' },
  upcoming: { icon: CalendarClock, iconClass: 'text-muted', barClass: 'bg-accent' },
  later: { icon: CalendarDays, iconClass: 'text-muted', barClass: 'bg-muted' },
  none: { icon: CircleSlash, iconClass: 'text-muted', barClass: 'bg-line-strong' },
}
