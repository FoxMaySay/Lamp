/**
 * Lightweight, dependency-free token estimation and model limit lookup shared by prompt budgeting,
 * compaction and the context manifest.
 *
 * CJK characters are counted near one token each and other visible characters at roughly a quarter
 * token; the estimate is intentionally conservative and gets calibrated against real usage later.
 * Unknown model names fall back to a conservative window so the upstream overflow path still works.
 */

const CJK_PATTERN = /[\u2E80-\u2FFF\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/u

export interface AiModelLimits {
  contextWindow: number
  maxOutputTokens: number
}

const UNKNOWN_MODEL_LIMITS: AiModelLimits = {
  contextWindow: 64_000,
  maxOutputTokens: 4096,
}

const MODEL_LIMIT_RULES: Array<{ pattern: RegExp, limits: AiModelLimits }> = [
  {
    pattern: /claude/iu,
    limits: { contextWindow: 200_000, maxOutputTokens: 8192 },
  },
  {
    pattern: /gpt-3\.5|gpt-35/iu,
    limits: { contextWindow: 16_000, maxOutputTokens: 4096 },
  },
  {
    pattern: /gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-4|gpt-5|chatgpt/iu,
    limits: { contextWindow: 128_000, maxOutputTokens: 8192 },
  },
  {
    pattern: /^o[134](?:-|$)|o1|o3|o4/iu,
    limits: { contextWindow: 128_000, maxOutputTokens: 8192 },
  },
  {
    pattern: /gemini/iu,
    limits: { contextWindow: 1_000_000, maxOutputTokens: 8192 },
  },
  {
    pattern: /deepseek/iu,
    limits: { contextWindow: 64_000, maxOutputTokens: 8192 },
  },
  {
    pattern: /kimi|moonshot/iu,
    limits: { contextWindow: 128_000, maxOutputTokens: 8192 },
  },
  {
    pattern: /glm|chatglm|zhipu/iu,
    limits: { contextWindow: 128_000, maxOutputTokens: 4096 },
  },
  {
    pattern: /qwen|tongyi|qwq/iu,
    limits: { contextWindow: 128_000, maxOutputTokens: 8192 },
  },
  {
    pattern: /grok/iu,
    limits: { contextWindow: 128_000, maxOutputTokens: 8192 },
  },
]

export function resolveAiModelLimits(model: string): AiModelLimits {
  const normalized = model.trim()
  if (normalized === '')
    return { ...UNKNOWN_MODEL_LIMITS }
  for (const rule of MODEL_LIMIT_RULES) {
    if (rule.pattern.test(normalized))
      return { ...rule.limits }
  }
  return { ...UNKNOWN_MODEL_LIMITS }
}

export function resolveAiContextWindow(model: string): number {
  return resolveAiModelLimits(model).contextWindow
}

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
