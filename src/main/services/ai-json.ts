/**
 * Tolerant JSON-object parsing for model tool arguments: plain JSON or one fenced JSON block.
 */

export function parseJsonObjectText(raw: string): Record<string, unknown> | null {
  const text = raw.trim()
  const fenced = /```(?:json)?([\s\S]*?)```/u.exec(text)
  const candidate = (fenced?.[1] ?? text).trim()
  try {
    const parsed: unknown = JSON.parse(candidate)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  }
  catch {
    return null
  }
}
