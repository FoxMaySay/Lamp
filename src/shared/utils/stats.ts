/**
 * Pure task and activity statistics for the statistics page.
 *
 * Completed tasks are bucketed by the local calendar day of `completedAt`. The activity heatmap
 * spans whole Monday-first weeks from the Monday on or before January 1 to the Sunday on or after
 * December 31, using `null` cells for the padding days outside the year.
 */

import type { TaskDto, TaskPriority, TaskStatus } from '../types/task'
import { shiftDateKey, toLocalDateKey } from './date'
import { isTaskOpen, taskDisplayDueDate, taskDueState } from './task'

export type ActivityLevel = 0 | 1 | 2 | 3 | 4

export interface ActivityCell {
  date: string
  count: number
  level: ActivityLevel
  isFuture: boolean
  isToday: boolean
}

export type ActivityDay = ActivityCell | null

export interface HeatmapMonthLabel {
  month: number
  weekIndex: number
}

export interface ActivityHeatmap {
  year: number
  weeks: ActivityDay[][]
  months: HeatmapMonthLabel[]
  total: number
  activeDays: number
  longestStreak: number
}

export type TaskDueBucket = 'overdue' | 'today' | 'upcoming' | 'later' | 'none'

export interface TaskStats {
  total: number
  open: number
  done: number
  starred: number
  urgent: number
  doneRate: number
  byStatus: Record<TaskStatus, number>
  byPriority: Record<TaskPriority, number>
  byDue: Record<TaskDueBucket, number>
}

const MAX_LEVEL_THREE_COUNT = 5

function activityLevel(count: number): ActivityLevel {
  if (count <= 0) {
    return 0
  }
  if (count === 1) {
    return 1
  }
  if (count <= 3) {
    return 2
  }
  if (count <= MAX_LEVEL_THREE_COUNT) {
    return 3
  }
  return 4
}

/** Monday-first weekday offset: Monday is 0 and Sunday is 6. */
function mondayIndex(dateKey: string): number {
  const weekday = new Date(`${dateKey}T00:00:00.000Z`).getUTCDay()
  return (weekday + 6) % 7
}

export function buildActivityHeatmap(
  tasks: TaskDto[],
  year: number,
  todayKey: string,
): ActivityHeatmap {
  const counts = new Map<string, number>()
  const yearPrefix = `${String(year).padStart(4, '0')}-`
  for (const task of tasks) {
    if (task.status !== 'done' || task.completedAt === null) {
      continue
    }
    const completed = new Date(task.completedAt)
    if (Number.isNaN(completed.getTime())) {
      continue
    }
    const key = toLocalDateKey(completed)
    if (!key.startsWith(yearPrefix)) {
      continue
    }
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const yearStart = `${yearPrefix}01-01`
  const yearEnd = `${yearPrefix}12-31`
  const firstDay = shiftDateKey(yearStart, -mondayIndex(yearStart))
  const lastDay = shiftDateKey(yearEnd, 6 - mondayIndex(yearEnd))

  const weeks: ActivityDay[][] = []
  let week: ActivityDay[] = []
  for (let cursor = firstDay; cursor <= lastDay; cursor = shiftDateKey(cursor, 1)) {
    if (cursor < yearStart || cursor > yearEnd) {
      week.push(null)
    }
    else {
      const count = counts.get(cursor) ?? 0
      week.push({
        date: cursor,
        count,
        level: activityLevel(count),
        isFuture: cursor > todayKey,
        isToday: cursor === todayKey,
      })
    }
    if (week.length === 7) {
      weeks.push(week)
      week = []
    }
  }

  const months: HeatmapMonthLabel[] = []
  let lastLabelWeek = -2
  for (let month = 1; month <= 12; month++) {
    const firstOfMonth = `${yearPrefix}${String(month).padStart(2, '0')}-01`
    const weekIndex = weeks.findIndex(days => days.some(day => day?.date === firstOfMonth))
    if (weekIndex === -1 || weekIndex - lastLabelWeek < 2) {
      continue
    }
    months.push({ month, weekIndex })
    lastLabelWeek = weekIndex
  }

  let total = 0
  let activeDays = 0
  let longestStreak = 0
  let currentStreak = 0
  for (const days of weeks) {
    for (const day of days) {
      if (!day) {
        continue
      }
      total += day.count
      if (day.count > 0) {
        activeDays += 1
        currentStreak += 1
        if (currentStreak > longestStreak) {
          longestStreak = currentStreak
        }
      }
      else {
        currentStreak = 0
      }
    }
  }

  return {
    year,
    weeks,
    months,
    total,
    activeDays,
    longestStreak,
  }
}

export function buildTaskStats(tasks: TaskDto[], todayKey: string): TaskStats {
  const byStatus: Record<TaskStatus, number> = {
    todo: 0,
    in_progress: 0,
    done: 0,
    canceled: 0,
  }
  const byPriority: Record<TaskPriority, number> = {
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  }
  const byDue: Record<TaskDueBucket, number> = {
    overdue: 0,
    today: 0,
    upcoming: 0,
    later: 0,
    none: 0,
  }
  let starred = 0

  for (const task of tasks) {
    byStatus[task.status] += 1
    byPriority[task.priority] += 1
    if (task.starred) {
      starred += 1
    }
    if (isTaskOpen(task)) {
      byDue[taskDueState(taskDisplayDueDate(task, todayKey), todayKey) ?? 'none'] += 1
    }
  }

  const total = tasks.length
  const done = byStatus.done
  return {
    total,
    open: byStatus.todo + byStatus.in_progress,
    done,
    starred,
    urgent: byPriority[4],
    doneRate: total === 0
      ? 0
      : Math.round((done / total) * 100),
    byStatus,
    byPriority,
    byDue,
  }
}
