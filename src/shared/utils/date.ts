/**
 * ISO-8601 timestamp serialization and task date-key arithmetic shared across processes.
 *
 * Everything that crosses IPC or lands in the data file is a string, so a record written by one
 * process reads identically in another.
 * Task deadlines are local calendar days. Date-key arithmetic uses UTC to avoid DST shifts.
 */

export function toIsoDate(value: Date | string): string {
  return new Date(value).toISOString()
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function toIsoDateOrNull(value: Date | string | null | undefined): string | null {
  return value === null || value === undefined
    ? null
    : toIsoDate(value)
}

export function toLocalDateKey(value: Date): string {
  const year = String(value.getFullYear()).padStart(4, '0')
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function shiftDateKey(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) {
    return key
  }
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
