/**
 * Main-process context budget: resolves the effective model window and max output tokens,
 * applies the learned token-estimate calibration, and decides when auto compaction triggers.
 *
 * Calibration compares the latest real provider usage with the raw estimate from the context
 * manifest and stores one smoothed ratio per model in preferences; estimates add a safety margin
 * on top so the runner compacts before the upstream endpoint rejects the request.
 */

import type { AiConfigDto, ScriptAiUsageDto } from '@shared/types'
import type { LocalStore } from '../data/store'
import { resolveAiModelLimits } from '@shared/ai/tokens'
import { AI_BUDGET_LIMITS } from '@shared/types'
import { parseJsonObject } from './ai-json'
import { SCENE_BODY_BUDGET_CHARS } from './ai-prompt'

const CALIBRATION_PREFERENCE = 'ai.tokenCalibration'
const SAFETY_MARGIN = 1.15
const MIN_CALIBRATION_RATIO = 0.5
const MAX_CALIBRATION_RATIO = 2
const CALIBRATION_WRITE_EPSILON = 0.02
const CALIBRATION_SMOOTHING = 0.4
const MIN_CALIBRATION_ESTIMATE = 200
const MIN_RESERVED_TOKENS = 16_000
const MAX_RESERVED_WINDOW_SHARE = 0.2
const MIN_THRESHOLD_TOKENS = 1024
const MAX_KEEP_WINDOW_SHARE = 0.5
const SCENE_BODY_MIN_CHARS = 4000
const SCENE_BODY_THRESHOLD_SHARE = 0.4

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Scales the scene-body character budget down for small context windows so one scene cannot eat
 * the whole window; large windows keep the default ceiling.
 */
export function resolveSceneBodyBudgetChars(thresholdTokens: number): number {
  const scaled = Math.floor(thresholdTokens * SCENE_BODY_THRESHOLD_SHARE)
  return Math.max(SCENE_BODY_MIN_CHARS, Math.min(SCENE_BODY_BUDGET_CHARS, scaled))
}

export interface AiBudget {
  windowTokens: number
  maxOutputTokens: number
  reservedTokens: number
  thresholdTokens: number
  thresholdPercent: number
  keepTokens: number
  autoCompact: boolean
}

interface StoredCalibration {
  model: string
  ratio: number
}

function readStoredCalibration(preferences: Record<string, string>): StoredCalibration | null {
  const raw = preferences[CALIBRATION_PREFERENCE]
  if (!raw)
    return null
  const record = parseJsonObject(raw)
  if (!record || typeof record.model !== 'string' || typeof record.ratio !== 'number' || !Number.isFinite(record.ratio))
    return null
  return {
    model: record.model,
    ratio: clampNumber(record.ratio, MIN_CALIBRATION_RATIO, MAX_CALIBRATION_RATIO),
  }
}

export function resolveAiBudget(config: AiConfigDto): AiBudget {
  const limits = resolveAiModelLimits(config.model)
  const windowTokens = Math.max(
    AI_BUDGET_LIMITS.contextWindowMin,
    config.contextWindow ?? limits.contextWindow,
  )
  const maxOutputTokens = Math.min(
    windowTokens,
    Math.max(
      AI_BUDGET_LIMITS.maxOutputTokensMin,
      config.maxOutputTokens ?? limits.maxOutputTokens,
    ),
  )
  const thresholdPercent = clampNumber(
    config.compactThreshold ?? AI_BUDGET_LIMITS.defaultCompactThreshold,
    AI_BUDGET_LIMITS.compactThresholdMin,
    AI_BUDGET_LIMITS.compactThresholdMax,
  )
  const reservedTokens = Math.min(
    Math.max(maxOutputTokens, MIN_RESERVED_TOKENS),
    Math.floor(windowTokens * MAX_RESERVED_WINDOW_SHARE),
  )
  const thresholdByPercent = Math.floor(windowTokens * thresholdPercent / 100)
  const thresholdTokens = Math.max(MIN_THRESHOLD_TOKENS, Math.min(thresholdByPercent, windowTokens - reservedTokens))
  const keepTokens = Math.min(
    Math.max(
      config.compactKeepTokens ?? AI_BUDGET_LIMITS.defaultCompactKeepTokens,
      AI_BUDGET_LIMITS.compactKeepTokensMin,
    ),
    Math.max(
      AI_BUDGET_LIMITS.compactKeepTokensMin,
      Math.floor(windowTokens * MAX_KEEP_WINDOW_SHARE),
    ),
  )
  return {
    windowTokens,
    maxOutputTokens,
    reservedTokens,
    thresholdTokens,
    thresholdPercent,
    keepTokens,
    autoCompact: config.autoCompact !== false,
  }
}

export function calibrateAiTokens(
  rawTokens: number,
  preferences: Record<string, string>,
  model: string,
): number {
  if (rawTokens <= 0)
    return 0
  const calibration = readStoredCalibration(preferences)
  const ratio = calibration && calibration.model === model
    ? calibration.ratio
    : 1
  return Math.ceil(rawTokens * ratio * SAFETY_MARGIN)
}

function promptTokensFromUsage(usage: ScriptAiUsageDto, provider: AiConfigDto['provider']): number {
  if (typeof usage.promptTokens === 'number' && Number.isFinite(usage.promptTokens))
    return usage.promptTokens
  const input = usage.inputTokens ?? 0
  if (provider === 'anthropic')
    return input + (usage.cachedTokens ?? 0) + (usage.cacheCreationTokens ?? 0)
  return input
}

export async function updateTokenCalibration(
  store: LocalStore,
  model: string,
  estimatedRawTokens: number,
  usage: ScriptAiUsageDto | undefined,
  provider: AiConfigDto['provider'],
): Promise<void> {
  if (!usage || estimatedRawTokens < MIN_CALIBRATION_ESTIMATE)
    return
  const actual = promptTokensFromUsage(usage, provider)
  if (actual <= 0)
    return
  const observed = clampNumber(actual / estimatedRawTokens, MIN_CALIBRATION_RATIO, MAX_CALIBRATION_RATIO)
  try {
    const state = await store.read()
    const current = readStoredCalibration(state.preferences)
    const previous = current && current.model === model
      ? current.ratio
      : observed
    const next = Number((previous * (1 - CALIBRATION_SMOOTHING) + observed * CALIBRATION_SMOOTHING).toFixed(3))
    if (current && current.model === model && Math.abs(current.ratio - next) < CALIBRATION_WRITE_EPSILON)
      return
    await store.update((draft) => {
      draft.preferences[CALIBRATION_PREFERENCE] = JSON.stringify({
        model,
        ratio: clampNumber(next, MIN_CALIBRATION_RATIO, MAX_CALIBRATION_RATIO),
      })
      return null
    })
  }
  catch (cause) {
    console.error('[ai-budget] 写入 token 校准系数失败：', cause)
  }
}
