/**
 * ISO-8601 timestamp serialization shared by the store and the services.
 *
 * Everything that crosses IPC or lands in the data file is a string, so a record written by one
 * process reads identically in another.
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
