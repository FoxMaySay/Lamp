/**
 * Lightweight, dependency-free token estimation shared by prompt budgeting and the context manifest.
 *
 * CJK characters are counted near one token each and other visible characters at roughly a quarter
 * token; the estimate is intentionally conservative and gets calibrated against real usage later.
 */

const CJK_PATTERN = /[\u2E80-\u2FFF\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/u

export function estimateAiTokens(text: string): number {
  if (text === '')
    return 0
  let cjk = 0
  let other = 0
  for (const char of text) {
    if (CJK_PATTERN.test(char))
      cjk += 1
    else if (!/\s/u.test(char))
      other += 1
  }
  return Math.ceil(cjk * 1.05 + other * 0.3)
}

export function resolveAiContextWindow(model: string): number {
  const lower = model.toLowerCase()
  if (lower.includes('claude'))
    return 200_000
  if (lower.includes('deepseek'))
    return 64_000
  return 128_000
}

export function truncateToTokenBudget(text: string, budgetTokens: number): { text: string, truncated: boolean } {
  if (budgetTokens <= 0)
    return { text: '', truncated: text !== '' }
  if (estimateAiTokens(text) <= budgetTokens)
    return { text, truncated: false }
  let used = 0
  let end = 0
  const chars = Array.from(text)
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index] ?? ''
    const weight = CJK_PATTERN.test(char)
      ? 1.05
      : (/\s/u.test(char)
          ? 0
          : 0.3)
    if (Math.ceil(used + weight) > budgetTokens)
      break
    used += weight
    end = index + 1
  }
  return {
    text: chars.slice(0, end).join(''),
    truncated: true,
  }
}
