/**
 * Tolerant JSON-object parsing for model tool arguments and stored JSON preferences.
 */

export function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  }
  catch {
    return null
  }
}

export function parseJsonObjectText(raw: string): Record<string, unknown> | null {
  const text = raw.trim()
  const fenced = /```(?:json)?([\s\S]*?)```/u.exec(text)
  return parseJsonObject((fenced?.[1] ?? text).trim())
}
