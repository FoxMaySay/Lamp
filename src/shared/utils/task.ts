/**
 * Pure task ordering, filtering, due-date classification and recurrence rules shared by main and
 * renderer.
 *
 * One comparator keeps the persisted list, the composable state and the grouped page in the same
 * order: status group first, then newest first within the group (done by completion time).
 * An open recurring series keeps one row whose `dueDate` is its current occurrence (so an overdue
 * series stays overdue). Completing or canceling it in the main process stores that row as a
 * standalone terminal record and creates the next open occurrence. Future occurrences are derived from
 * `dueDate`, weekly by 7-day steps and monthly aligned to `recurrenceAnchorDay` clamped to month
 * length. Completed occurrences are ordinary `done` tasks with `completedAt`, so `stats.ts` counts
 * them without special cases.
 * `taskDueToday` matches a local day for open recurring tasks, and `dueDate` itself for non-recurring
 * or terminal tasks.
 */

import type { TaskDto, TaskFilter, TaskRecurrence } from '../types/task'
import { isTaskStatusTerminal, TASK_STATUSES, TASK_UPCOMING_DAYS } from '../types/task'
import { dayOfMonth, daysBetweenDateKeys, daysInMonthKey, shiftDateKey } from './date'

export type TaskDueState = 'overdue' | 'today' | 'upcoming' | 'later'

type RecurringTask = Pick<TaskDto, 'dueDate' | 'recurrence' | 'recurrenceAnchorDay'>
type RecurrenceKind = Exclude<TaskRecurrence, 'none'>

interface RecurrenceRule {
  occursOn: (dueDate: string, dateKey: string, anchorDay: number) => boolean
  nextOnOrAfter: (dueDate: string, fromKey: string, anchorDay: number) => string
}

function compareDesc(a: string, b: string): number {
  if (a === b) {
    return 0
  }
  return a < b
    ? 1
    : -1
}

function statusRank(task: TaskDto): number {
  return TASK_STATUSES.indexOf(task.status)
}

function compareTasks(a: TaskDto, b: TaskDto): number {
  const rankDiff = statusRank(a) - statusRank(b)
  if (rankDiff !== 0) {
    return rankDiff
  }
  if (a.status === 'done' && b.status === 'done') {
    const doneDiff = compareDesc(a.completedAt ?? a.updatedAt, b.completedAt ?? b.updatedAt)
    if (doneDiff !== 0) {
      return doneDiff
    }
  }
  else if (a.status === 'canceled' && b.status === 'canceled') {
    const canceledDiff = compareDesc(a.updatedAt, b.updatedAt)
    if (canceledDiff !== 0) {
      return canceledDiff
    }
  }
  else {
    const createdDiff = compareDesc(a.createdAt, b.createdAt)
    if (createdDiff !== 0) {
      return createdDiff
    }
  }
  return compareDesc(a.id, b.id)
}

export function sortTasks(tasks: TaskDto[]): TaskDto[] {
  return [
    ...tasks,
  ].sort(compareTasks)
}

export function isTaskOpen(task: TaskDto): boolean {
  return !isTaskStatusTerminal(task.status)
}

export function taskDueState(dueDate: string | null, todayKey: string): TaskDueState | null {
  if (dueDate === null) {
    return null
  }
  if (dueDate < todayKey) {
    return 'overdue'
  }
  if (dueDate === todayKey) {
    return 'today'
  }
  if (dueDate <= shiftDateKey(todayKey, TASK_UPCOMING_DAYS)) {
    return 'upcoming'
  }
  return 'later'
}

export function matchesTaskFilter(task: TaskDto, filter: TaskFilter): boolean {
  if (filter === 'all') {
    return true
  }
  return task.status === filter
}

function monthlyAnchorDay(task: RecurringTask, dueDate: string): number {
  return task.recurrenceAnchorDay ?? dayOfMonth(dueDate)
}

const RECURRENCE_RULES: Record<RecurrenceKind, RecurrenceRule> = {
  daily: {
    occursOn: () => true,
    nextOnOrAfter: (_dueDate, fromKey) => fromKey,
  },
  weekly: {
    occursOn: (dueDate, dateKey) => daysBetweenDateKeys(dueDate, dateKey) % 7 === 0,
    nextOnOrAfter: (dueDate, fromKey) => {
      const steps = Math.ceil(daysBetweenDateKeys(dueDate, fromKey) / 7)
      return shiftDateKey(dueDate, steps * 7)
    },
  },
  monthly: {
    occursOn: (_dueDate, dateKey, anchorDay) =>
      dayOfMonth(dateKey) === Math.min(anchorDay, daysInMonthKey(dateKey)),
    nextOnOrAfter: (_dueDate, fromKey, anchorDay) => {
      let year = Number(fromKey.slice(0, 4))
      let month = Number(fromKey.slice(5, 7))
      const build = (): string => {
        const key = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`
        const day = Math.min(anchorDay, daysInMonthKey(key))
        return `${key.slice(0, 8)}${String(day).padStart(2, '0')}`
      }
      let candidate = build()
      if (candidate < fromKey) {
        month += 1
        if (month > 12) {
          month = 1
          year += 1
        }
        candidate = build()
      }
      return candidate
    },
  },
}

export function taskOccursOnDate(task: RecurringTask, dateKey: string): boolean {
  if (task.dueDate === null || dateKey < task.dueDate) {
    return false
  }
  if (task.recurrence === 'none') {
    return dateKey === task.dueDate
  }
  const rule = RECURRENCE_RULES[task.recurrence]
  return rule.occursOn(task.dueDate, dateKey, monthlyAnchorDay(task, task.dueDate))
}

export function nextTaskOccurrence(task: RecurringTask, fromKey: string): string | null {
  if (task.dueDate === null) {
    return null
  }
  if (task.recurrence === 'none') {
    return task.dueDate >= fromKey
      ? task.dueDate
      : null
  }
  if (task.dueDate >= fromKey) {
    return task.dueDate
  }
  const rule = RECURRENCE_RULES[task.recurrence]
  return rule.nextOnOrAfter(task.dueDate, fromKey, monthlyAnchorDay(task, task.dueDate))
}

export function taskDueToday(task: TaskDto, todayKey: string): boolean {
  if (task.dueDate === null) {
    return false
  }
  if (task.recurrence === 'none' || isTaskStatusTerminal(task.status)) {
    return task.dueDate === todayKey
  }
  return taskOccursOnDate(task, todayKey)
}
