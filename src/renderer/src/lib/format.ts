/**
 * Locale-aware date/time formatting and compact token counts for settings and AI metadata.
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

export function splitDuration(seconds: number): { minutes: number, seconds: number } {
  const total = Math.max(0, Math.round(seconds))
  return {
    minutes: Math.floor(total / 60),
    seconds: total % 60,
  }
}

export function formatCompactTokens(value: number): string {
  if (value >= 1000)
    return `${(value / 1000).toFixed(1).replace(/\.0$/u, '')}k`
  return String(value)
}
