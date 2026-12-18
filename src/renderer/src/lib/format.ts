/**
 * Locale-aware date/time formatting for settings and skill metadata.
 */

export function formatDateTime(value: string | null | undefined, locale: string): string {
  if (!value) {
    return '—'
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return value
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed)
}
