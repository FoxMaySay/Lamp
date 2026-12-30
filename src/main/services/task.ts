/**
 * Personal tasks: title, Markdown description, status, priority, starring, an optional local due
 * date and a recurrence rule.
 *
 * The title is normalized to one nonempty line. The description preserves Markdown indentation
 * and line breaks. Length limits count code points. The service owns the completion timestamp.
 * Deleting only stamps `deletedAt`, so the row survives in the deleted-task bin until it is purged.
 * Restoring a task also reopens its soft-deleted project so the task always returns to a container.
 * A recurrence rule requires a due date; clearing the due date clears the recurrence. Completing
 * a recurring task advances `dueDate` to the next occurrence and keeps the task open; a calendar
 * completion can pin the occurrence being completed with `occurrenceDate`.
 */

import type { TaskCreateInput, TaskDto, TaskPriority, TaskRecurrence, TaskStatus, TaskUpdateInput } from '@shared/types'
import type { LocalStore, TaskRecord } from '../data/store'
import {
  isTaskPriority,
  isTaskRecurrence,
  isTaskStatus,
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
} from '@shared/types'
import { dayOfMonth, nowIso, shiftDateKey, toLocalDateKey } from '@shared/utils/date'
import { nextTaskOccurrence, sortTasks, taskOccursOnDate } from '@shared/utils/task'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'
import { restoreTaskProject } from './project'

const CONTROL_PATTERN = /[\p{Cc}\p{Cs}]/gu
const DATE_KEY_PATTERN = /^(?!0000)\d{4}-\d{2}-\d{2}$/u
type TaskInput = Partial<Record<keyof TaskCreateInput | keyof TaskUpdateInput, unknown>>

function invalid(field: string): DomainError {
  return new DomainError('INVALID_TASK_INPUT', { resource: 'task', field })
}

function assertTitle(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw invalid('title')
  }
  const title = raw
    .replace(/\r\n?/gu, '\n')
    .replace(CONTROL_PATTERN, char => (char === '\n' || char === '\t'
      ? ' '
      : ''))
    .replace(/\s+/gu, ' ')
    .trim()
  if (title === '' || [
    ...title,
  ].length > TASK_TITLE_MAX_LENGTH) {
    throw invalid('title')
  }
  return title
}

function assertDescription(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw invalid('description')
  }
  const description = raw
    .replace(/\r\n?/gu, '\n')
    .replace(CONTROL_PATTERN, char => (char === '\n' || char === '\t'
      ? char
      : ''))
  if ([
    ...description,
  ].length > TASK_DESCRIPTION_MAX_LENGTH) {
    throw invalid('description')
  }
  return description.trim() === ''
    ? ''
    : description
}

function assertStatus(raw: unknown): TaskStatus {
  if (!isTaskStatus(raw)) {
    throw invalid('status')
  }
  return raw
}

function assertPriority(raw: unknown): TaskPriority {
  if (!isTaskPriority(raw)) {
    throw invalid('priority')
  }
  return raw
}

function assertStarred(raw: unknown): boolean {
  if (typeof raw !== 'boolean') {
    throw invalid('starred')
  }
  return raw
}

function parseDueDate(raw: unknown): string | null {
  if (raw === null) {
    return null
  }
  if (typeof raw !== 'string' || !DATE_KEY_PATTERN.test(raw)) {
    throw invalid('dueDate')
  }
  const date = new Date(`${raw}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    throw invalid('dueDate')
  }
  return raw
}

function assertRecurrence(raw: unknown): TaskRecurrence {
  if (!isTaskRecurrence(raw)) {
    throw invalid('recurrence')
  }
  return raw
}

function parseOccurrenceDate(raw: unknown): string {
  const value = parseDueDate(raw)
  if (value === null) {
    throw invalid('occurrenceDate')
  }
  return value
}

function toDto(record: TaskRecord): TaskDto {
  return {
    id: record.id,
    projectId: record.projectId,
    title: record.title,
    description: record.description,
    status: record.status,
    priority: record.priority,
    starred: record.starred,
    dueDate: record.dueDate,
    recurrence: record.recurrence,
    recurrenceAnchorDay: record.recurrenceAnchorDay,
    completedAt: record.completedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    deletedAt: record.deletedAt,
  }
}

export async function listTasks(store: LocalStore): Promise<TaskDto[]> {
  const state = await store.read()
  return sortTasks(state.tasks
    .filter(record => record.deletedAt === null)
    .map(toDto))
}

export async function listDeletedTasks(store: LocalStore): Promise<TaskDto[]> {
  const state = await store.read()
  return state.tasks
    .filter(record => record.deletedAt !== null)
    .map(toDto)
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
}

export async function createTask(store: LocalStore, input: TaskInput): Promise<TaskDto> {
  if (typeof input.projectId !== 'string' || input.projectId.trim() === '') {
    throw invalid('projectId')
  }
  const projectId = input.projectId
  const title = assertTitle(input.title)
  const description = input.description === undefined
    ? ''
    : assertDescription(input.description)
  const status = input.status === undefined
    ? 'todo'
    : assertStatus(input.status)
  const priority = input.priority === undefined
    ? 0
    : assertPriority(input.priority)
  const dueDate = input.dueDate === undefined
    ? null
    : parseDueDate(input.dueDate)
  const recurrence = input.recurrence === undefined
    ? 'none'
    : assertRecurrence(input.recurrence)
  if (recurrence !== 'none' && dueDate === null) {
    throw invalid('recurrence')
  }
  const recurrenceAnchorDay = recurrence === 'monthly' && dueDate !== null
    ? dayOfMonth(dueDate)
    : null

  return store.update((state) => {
    if (!state.projects.some(project => project.id === projectId)) {
      throw invalid('projectId')
    }
    const now = nowIso()
    const record: TaskRecord = {
      id: uuid7(),
      projectId,
      title,
      description,
      status,
      priority,
      starred: false,
      dueDate,
      recurrence,
      recurrenceAnchorDay,
      completedAt: status === 'done'
        ? now
        : null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    state.tasks.push(record)
    return toDto(record)
  })
}

export async function updateTask(
  store: LocalStore,
  taskId: string,
  input: TaskInput,
): Promise<TaskDto> {
  const title = input.title === undefined
    ? undefined
    : assertTitle(input.title)
  const description = input.description === undefined
    ? undefined
    : assertDescription(input.description)
  const status = input.status === undefined
    ? undefined
    : assertStatus(input.status)
  const priority = input.priority === undefined
    ? undefined
    : assertPriority(input.priority)
  const starred = input.starred === undefined
    ? undefined
    : assertStarred(input.starred)
  const dueDate = input.dueDate === undefined
    ? undefined
    : parseDueDate(input.dueDate)
  const recurrence = input.recurrence === undefined
    ? undefined
    : assertRecurrence(input.recurrence)
  const occurrenceDate = input.occurrenceDate === undefined
    ? undefined
    : parseOccurrenceDate(input.occurrenceDate)
  if (occurrenceDate !== undefined && status !== 'done') {
    throw invalid('occurrenceDate')
  }

  return store.update((state) => {
    const task = state.tasks.find(item => item.id === taskId && item.deletedAt === null)
    if (!task) {
      throw new DomainError('TASK_NOT_FOUND', { taskId })
    }
    const nextDueDate = dueDate === undefined
      ? task.dueDate
      : dueDate
    const nextRecurrence = recurrence === undefined
      ? (nextDueDate === null
          ? 'none'
          : task.recurrence)
      : recurrence
    if (nextRecurrence !== 'none' && nextDueDate === null) {
      throw invalid('recurrence')
    }
    const recurrenceChanged = recurrence !== undefined && recurrence !== task.recurrence
    const nextAnchorDay = nextRecurrence !== 'monthly' || nextDueDate === null
      ? null
      : dueDate !== undefined || recurrenceChanged
        ? dayOfMonth(nextDueDate)
        : task.recurrenceAnchorDay ?? dayOfMonth(nextDueDate)
    const nextRule = {
      dueDate: nextDueDate,
      recurrence: nextRecurrence,
      recurrenceAnchorDay: nextAnchorDay,
    }
    if (occurrenceDate !== undefined && (
      nextRecurrence === 'none' || nextDueDate === null || !taskOccursOnDate(nextRule, occurrenceDate)
    )) {
      throw invalid('occurrenceDate')
    }
    const now = nowIso()
    const completingRecurring = status === 'done'
      && task.status !== 'done'
      && nextRecurrence !== 'none'
      && nextDueDate !== null
    let resolvedDueDate = nextDueDate
    if (completingRecurring) {
      const todayKey = toLocalDateKey(new Date(now))
      const selectedKey = occurrenceDate ?? nextDueDate
      const baseKey = selectedKey > todayKey
        ? selectedKey
        : todayKey
      resolvedDueDate = nextTaskOccurrence(nextRule, shiftDateKey(baseKey, 1)) ?? nextDueDate
    }
    if (title !== undefined) {
      task.title = title
    }
    if (description !== undefined) {
      task.description = description
    }
    if (priority !== undefined) {
      task.priority = priority
    }
    if (starred !== undefined) {
      task.starred = starred
    }
    if (dueDate !== undefined || recurrence !== undefined || completingRecurring) {
      task.dueDate = resolvedDueDate
      task.recurrence = nextRecurrence
      task.recurrenceAnchorDay = nextAnchorDay
    }
    if (completingRecurring) {
      task.status = 'todo'
      task.completedAt = null
    }
    else if (status !== undefined && status !== task.status) {
      task.status = status
      task.completedAt = status === 'done'
        ? now
        : null
    }
    task.updatedAt = now
    return toDto(task)
  })
}

export async function deleteTask(store: LocalStore, taskId: string): Promise<null> {
  await store.update((state) => {
    const task = state.tasks.find(item => item.id === taskId && item.deletedAt === null)
    if (!task) {
      throw new DomainError('TASK_NOT_FOUND', { taskId })
    }
    const now = nowIso()
    task.deletedAt = now
    task.updatedAt = now
  })
  return null
}

export async function restoreTask(store: LocalStore, taskId: string): Promise<TaskDto> {
  return store.update((state) => {
    const task = state.tasks.find(item => item.id === taskId && item.deletedAt !== null)
    if (!task) {
      throw new DomainError('TASK_NOT_FOUND', { taskId })
    }
    task.projectId = restoreTaskProject(state, task.projectId)
    task.deletedAt = null
    task.updatedAt = nowIso()
    return toDto(task)
  })
}

export async function purgeTask(store: LocalStore, taskId: string): Promise<null> {
  await store.update((state) => {
    const index = state.tasks.findIndex(item => item.id === taskId && item.deletedAt !== null)
    if (index === -1) {
      throw new DomainError('TASK_NOT_FOUND', { taskId })
    }
    state.tasks.splice(index, 1)
  })
  return null
}
