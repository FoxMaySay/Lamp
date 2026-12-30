/**
 * Personal task DTOs, closed value sets and length limits.
 *
 * `dueDate` is a local-calendar `YYYY-MM-DD` string without a time or timezone, so a deadline never
 * drifts across time zones; `completedAt` is set by the main process when a task enters the done
 * status and cleared when it leaves. The status array order is also the list group order.
 * `recurrence` repeats the task from `dueDate` onward; any value other than `none` requires a due
 * date. On an open recurring task, `dueDate` is its current occurrence: completing it turns that
 * row into a standalone non-recurring `done` task with `completedAt` and creates a new open row for
 * the next occurrence. `recurrenceAnchorDay` preserves the monthly day-of-month across short months. `TaskUpdateInput.occurrenceDate` pins the calendar
 * occurrence being completed (requires `status: 'done'`).
 *
 * Deleting marks `deletedAt` and keeps the row in the deleted-task bin until it is restored or
 * purged; the active list never sees a deleted task.
 */

export const TASK_STATUSES = [
  'todo',
  'in_progress',
  'done',
  'canceled',
] as const

export type TaskStatus = (typeof TASK_STATUSES)[number]

export const TASK_FILTERS = [
  'all',
  ...TASK_STATUSES,
] as const

export type TaskFilter = (typeof TASK_FILTERS)[number]

export const TASK_PRIORITIES = [
  0,
  1,
  2,
  3,
  4,
] as const

export type TaskPriority = (typeof TASK_PRIORITIES)[number]

export const TASK_RECURRENCES = [
  'none',
  'daily',
  'weekly',
  'monthly',
] as const

export type TaskRecurrence = (typeof TASK_RECURRENCES)[number]

export const TASK_TITLE_MAX_LENGTH = 200
export const TASK_DESCRIPTION_MAX_LENGTH = 10_000
export const TASK_UPCOMING_DAYS = 7

export interface TaskDto {
  id: string
  projectId: string | null
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  starred: boolean
  dueDate: string | null
  recurrence: TaskRecurrence
  recurrenceAnchorDay: number | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface TaskCreateInput {
  projectId: string
  title: string
  description?: string
  status?: TaskStatus
  priority?: TaskPriority
  dueDate?: string | null
  recurrence?: TaskRecurrence
}

export interface TaskUpdateInput {
  title?: string
  description?: string
  status?: TaskStatus
  priority?: TaskPriority
  starred?: boolean
  dueDate?: string | null
  recurrence?: TaskRecurrence
  occurrenceDate?: string
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && (TASK_STATUSES as readonly string[]).includes(value)
}

export function isTaskFilter(value: unknown): value is TaskFilter {
  return typeof value === 'string' && (TASK_FILTERS as readonly string[]).includes(value)
}

export function isTaskPriority(value: unknown): value is TaskPriority {
  return typeof value === 'number' && (TASK_PRIORITIES as readonly number[]).includes(value)
}

export function isTaskRecurrence(value: unknown): value is TaskRecurrence {
  return typeof value === 'string' && (TASK_RECURRENCES as readonly string[]).includes(value)
}

export function isTaskStatusTerminal(status: TaskStatus): boolean {
  return status === 'done' || status === 'canceled'
}
