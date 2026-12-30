/**
 * Pure task ordering, filtering and due-date classification shared by main and renderer.
 *
 * One comparator keeps the persisted list, the composable state and the grouped page in the same
 * order: status group first, then newest first within the group (done by completion time).
 */

import type { TaskDto, TaskFilter } from '../types/task'
import { isTaskStatusTerminal, TASK_STATUSES, TASK_UPCOMING_DAYS } from '../types/task'
import { shiftDateKey } from './date'

export type TaskDueState = 'overdue' | 'today' | 'upcoming' | 'later'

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

export function matchesTaskFilter(task: TaskDto, filter: TaskFilter, todayKey: string): boolean {
  if (filter === 'all') {
    return true
  }
  if (filter === 'done') {
    return task.status === 'done'
  }
  if (!isTaskOpen(task) || task.dueDate === null) {
    return false
  }
  if (filter === 'today') {
    return task.dueDate <= todayKey
  }
  return task.dueDate > todayKey
    && task.dueDate <= shiftDateKey(todayKey, TASK_UPCOMING_DAYS)
}
