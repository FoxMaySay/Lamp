/**
 * Task presentation metadata shared by the row, the group header and the detail panel: status and
 * priority icons with their semantic tones, plus due-date labels and chip styling.
 *
 * Tones come from design tokens only, so the same metadata works across light, dark and eye-care.
 */

import type { TaskPriority, TaskRecurrence, TaskStatus } from '@shared/types'
import type { TaskDueState } from '@shared/utils/task'
import type { Component } from 'vue'
import { TASK_PRIORITIES } from '@shared/types'
import { shiftDateKey } from '@shared/utils/date'
import {
  Circle,
  CircleCheck,
  CircleDot,
  CircleX,
  Minus,
  SignalHigh,
  SignalLow,
  SignalMedium,
  TriangleAlert,
} from 'lucide-vue-next'

export interface TaskMeta {
  icon: Component
  className: string
}

export const TASK_STATUS_META: Record<TaskStatus, TaskMeta> = {
  todo: { icon: Circle, className: 'text-muted' },
  in_progress: { icon: CircleDot, className: 'text-warning' },
  done: { icon: CircleCheck, className: 'text-success' },
  canceled: { icon: CircleX, className: 'text-muted' },
}

export const TASK_PRIORITY_META: Record<TaskPriority, TaskMeta> = {
  0: { icon: Minus, className: 'text-muted/60' },
  1: { icon: SignalLow, className: 'text-muted' },
  2: { icon: SignalMedium, className: 'text-ink-soft' },
  3: { icon: SignalHigh, className: 'text-ink' },
  4: { icon: TriangleAlert, className: 'text-danger' },
}

/** Highest priority first, matching the order of the row's priority menu. */
export const TASK_PRIORITY_MENU_ORDER: TaskPriority[] = [
  ...TASK_PRIORITIES,
].reverse()

export const TASK_PRIORITY_KEYS: Record<TaskPriority, string> = {
  0: 'none',
  1: 'low',
  2: 'medium',
  3: 'high',
  4: 'urgent',
}

export const TASK_RECURRENCE_LABEL_KEYS: Record<TaskRecurrence, string> = {
  none: 'app.tasks.recurrence.none',
  daily: 'app.tasks.recurrence.daily',
  weekly: 'app.tasks.recurrence.weekly',
  monthly: 'app.tasks.recurrence.monthly',
}

export interface DueDateLabels {
  today: string
  tomorrow: string
}

export function formatDueDateLabel(
  dueDate: string,
  todayKey: string,
  locale: string,
  labels: DueDateLabels,
): string {
  if (dueDate === todayKey) {
    return labels.today
  }
  if (dueDate === shiftDateKey(todayKey, 1)) {
    return labels.tomorrow
  }
  const date = new Date(`${dueDate}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) {
    return dueDate
  }
  const sameYear = dueDate.slice(0, 4) === todayKey.slice(0, 4)
  return new Intl.DateTimeFormat(locale, sameYear
    ? { month: 'short', day: 'numeric', timeZone: 'UTC' }
    : {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(date)
}

export function dueDateToneClass(dueState: TaskDueState | null): string {
  if (dueState === 'overdue') {
    return 'bg-danger-soft text-danger-soft-foreground'
  }
  if (dueState === 'today') {
    return 'bg-warning-soft text-warning-soft-foreground'
  }
  return 'bg-surface-2 text-muted'
}
