/**
 * Month-grid helpers for the calendar page.
 *
 * Due dates are local-calendar `YYYY-MM-DD` keys without a timezone; grid math uses UTC so DST
 * transitions never shift a cell into the wrong day or week. Weeks start on Monday to match the
 * existing due-date picker.
 */

export const DAYS_IN_WEEK = 7

const DAY_MS = 86_400_000

export interface CalendarDay {
  key: string
  day: number
  inMonth: boolean
}

export type CalendarWeek = CalendarDay[]

export function toMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7)
}

function monthStart(monthKey: string): Date {
  return new Date(`${monthKey}-01T00:00:00.000Z`)
}

function daysInMonth(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const date = monthStart(monthKey)
  if (Number.isNaN(date.getTime())) {
    return monthKey
  }
  date.setUTCMonth(date.getUTCMonth() + delta)
  return date.toISOString().slice(0, 7)
}

export function moveDateToMonth(dateKey: string, monthKey: string): string {
  const target = monthStart(monthKey)
  const day = Number(dateKey.slice(8, 10))
  if (Number.isNaN(target.getTime()) || !Number.isFinite(day)) {
    return dateKey
  }
  const clamped = Math.min(Math.max(day, 1), daysInMonth(target))
  return `${monthKey}-${String(clamped).padStart(2, '0')}`
}

export function buildMonthGrid(monthKey: string): CalendarWeek[] {
  const first = monthStart(monthKey)
  if (Number.isNaN(first.getTime())) {
    return []
  }
  // Monday-first offset: UTC weekday 0 (Sunday) becomes column 6.
  const offset = (first.getUTCDay() + 6) % 7
  const start = new Date(first)
  start.setUTCDate(1 - offset)
  const cellCount = Math.ceil((offset + daysInMonth(first)) / DAYS_IN_WEEK) * DAYS_IN_WEEK
  const days: CalendarDay[] = Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(start.getTime() + index * DAY_MS)
    const key = date.toISOString().slice(0, 10)
    return {
      key,
      day: date.getUTCDate(),
      inMonth: toMonthKey(key) === monthKey,
    }
  })
  const weeks: CalendarWeek[] = []
  for (let index = 0; index < days.length; index += DAYS_IN_WEEK) {
    weeks.push(days.slice(index, index + DAYS_IN_WEEK))
  }
  return weeks
}
