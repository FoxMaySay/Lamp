/**
 * Local AI endpoint settings: provider type, request URL, API key and model stored in app_preferences.
 *
 * All requests run in the main process, so the config lives here rather than in renderer storage.
 * A partial configuration reads back as an empty config; chat turns refuse to start until all four
 * fields are present. Saving a full config verifies it against the upstream endpoint before persisting.
 */

import type { AiConfigDto, AiConfigUpdateInput, AiProvider } from '@shared/types'
import type { LocalStore } from '../data/store'
import { AI_BUDGET_LIMITS, AI_CONFIG_LIMITS, isAiProvider } from '@shared/types'
import { verifyAiConfig } from './ai-client'
import { DomainError } from './errors'

const PREFERENCE_KEYS = {
  provider: 'ai.provider',
  baseUrl: 'ai.baseUrl',
  apiKey: 'ai.apiKey',
  model: 'ai.model',
  contextWindow: 'ai.contextWindow',
  maxOutputTokens: 'ai.maxOutputTokens',
  autoCompact: 'ai.autoCompact',
  compactKeepTokens: 'ai.compactKeepTokens',
  compactThreshold: 'ai.compactThreshold',
} as const

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/u, '')
}

function isEmptyField(value: unknown): boolean {
  return typeof value === 'string' && value.trim() === ''
}

function emptyConfig(): AiConfigDto {
  return {
    provider: 'openai',
    baseUrl: '',
    apiKey: '',
    model: '',
  }
}

function parseNumberPreference(raw: string | undefined, min: number, max: number): number | undefined {
  if (raw === undefined || raw === '')
    return undefined
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : undefined
}

function readBudgetPreferences(preferences: Record<string, string>): Partial<AiConfigDto> {
  const result: Partial<AiConfigDto> = {}
  const contextWindow = parseNumberPreference(
    preferences[PREFERENCE_KEYS.contextWindow],
    AI_BUDGET_LIMITS.contextWindowMin,
    AI_BUDGET_LIMITS.contextWindowMax,
  )
  if (contextWindow !== undefined)
    result.contextWindow = contextWindow
  const maxOutputTokens = parseNumberPreference(
    preferences[PREFERENCE_KEYS.maxOutputTokens],
    AI_BUDGET_LIMITS.maxOutputTokensMin,
    AI_BUDGET_LIMITS.maxOutputTokensMax,
  )
  if (maxOutputTokens !== undefined)
    result.maxOutputTokens = maxOutputTokens
  const autoCompact = preferences[PREFERENCE_KEYS.autoCompact]
  if (autoCompact === '0' || autoCompact === '1')
    result.autoCompact = autoCompact === '1'
  const compactKeepTokens = parseNumberPreference(
    preferences[PREFERENCE_KEYS.compactKeepTokens],
    AI_BUDGET_LIMITS.compactKeepTokensMin,
    AI_BUDGET_LIMITS.compactKeepTokensMax,
  )
  if (compactKeepTokens !== undefined)
    result.compactKeepTokens = compactKeepTokens
  const compactThreshold = parseNumberPreference(
    preferences[PREFERENCE_KEYS.compactThreshold],
    AI_BUDGET_LIMITS.compactThresholdMin,
    AI_BUDGET_LIMITS.compactThresholdMax,
  )
  if (compactThreshold !== undefined)
    result.compactThreshold = compactThreshold
  return result
}

export function configFromPreferences(preferences: Record<string, string>): AiConfigDto {
  const rawProvider = preferences[PREFERENCE_KEYS.provider]
  return {
    provider: isAiProvider(rawProvider)
      ? rawProvider
      : 'openai',
    baseUrl: preferences[PREFERENCE_KEYS.baseUrl] ?? '',
    apiKey: preferences[PREFERENCE_KEYS.apiKey] ?? '',
    model: preferences[PREFERENCE_KEYS.model] ?? '',
    ...readBudgetPreferences(preferences),
  }
}

export function resolveAiConfig(config: AiConfigDto): AiConfigDto | null {
  const baseUrl = normalizeBaseUrl(config.baseUrl)
  const apiKey = config.apiKey.trim()
  const model = config.model.trim()
  if (!baseUrl || !apiKey || !model)
    return null
  return {
    provider: config.provider,
    baseUrl,
    apiKey,
    model,
    ...(config.contextWindow !== undefined
      ? { contextWindow: config.contextWindow }
      : {}),
    ...(config.maxOutputTokens !== undefined
      ? { maxOutputTokens: config.maxOutputTokens }
      : {}),
    ...(config.autoCompact !== undefined
      ? { autoCompact: config.autoCompact }
      : {}),
    ...(config.compactKeepTokens !== undefined
      ? { compactKeepTokens: config.compactKeepTokens }
      : {}),
    ...(config.compactThreshold !== undefined
      ? { compactThreshold: config.compactThreshold }
      : {}),
  }
}

export async function getAiConfig(store: LocalStore): Promise<AiConfigDto> {
  const state = await store.read()
  return state.preferences[PREFERENCE_KEYS.apiKey] === undefined
    ? emptyConfig()
    : configFromPreferences(state.preferences)
}

function assertValidConfig(input: AiConfigUpdateInput): AiConfigDto {
  if (!input || typeof input !== 'object') {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'body' })
  }
  if (!isAiProvider(input.provider)) {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'provider' })
  }
  const provider: AiProvider = input.provider

  if (typeof input.baseUrl !== 'string') {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'baseUrl' })
  }
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  if (!baseUrl || baseUrl.length > AI_CONFIG_LIMITS.baseUrlMaxLength) {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'baseUrl' })
  }
  try {
    const parsed = new URL(baseUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
      throw new Error('protocol')
  }
  catch {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'baseUrl' })
  }

  if (typeof input.apiKey !== 'string') {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'apiKey' })
  }
  const apiKey = input.apiKey.trim()
  if (!apiKey || apiKey.length > AI_CONFIG_LIMITS.apiKeyMaxLength) {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'apiKey' })
  }

  if (typeof input.model !== 'string') {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'model' })
  }
  const model = input.model.trim()
  if (!model || model.length > AI_CONFIG_LIMITS.modelMaxLength) {
    throw new DomainError('INVALID_AI_CONFIG', { field: 'model' })
  }

  const contextWindow = assertOptionalInteger(
    input.contextWindow,
    'contextWindow',
    AI_BUDGET_LIMITS.contextWindowMin,
    AI_BUDGET_LIMITS.contextWindowMax,
  )
  const maxOutputTokens = assertOptionalInteger(
    input.maxOutputTokens,
    'maxOutputTokens',
    AI_BUDGET_LIMITS.maxOutputTokensMin,
    AI_BUDGET_LIMITS.maxOutputTokensMax,
  )
  const compactKeepTokens = assertOptionalInteger(
    input.compactKeepTokens,
    'compactKeepTokens',
    AI_BUDGET_LIMITS.compactKeepTokensMin,
    AI_BUDGET_LIMITS.compactKeepTokensMax,
  )
  const compactThreshold = assertOptionalInteger(
    input.compactThreshold,
    'compactThreshold',
    AI_BUDGET_LIMITS.compactThresholdMin,
    AI_BUDGET_LIMITS.compactThresholdMax,
  )
  if (input.autoCompact !== undefined && typeof input.autoCompact !== 'boolean')
    throw new DomainError('INVALID_AI_CONFIG', { field: 'autoCompact' })

  return {
    provider,
    baseUrl,
    apiKey,
    model,
    ...(contextWindow !== undefined
      ? { contextWindow }
      : {}),
    ...(maxOutputTokens !== undefined
      ? { maxOutputTokens }
      : {}),
    ...(input.autoCompact !== undefined
      ? { autoCompact: input.autoCompact }
      : {}),
    ...(compactKeepTokens !== undefined
      ? { compactKeepTokens }
      : {}),
    ...(compactThreshold !== undefined
      ? { compactThreshold }
      : {}),
  }
}

function assertOptionalInteger(value: unknown, field: string, min: number, max: number): number | undefined {
  if (value === undefined || value === null)
    return undefined
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new DomainError('INVALID_AI_CONFIG', { field })
  return value
}

function writeBudgetPreferences(preferences: Record<string, string>, config: AiConfigDto): void {
  for (const [key, value] of [
    [PREFERENCE_KEYS.contextWindow, config.contextWindow],
    [PREFERENCE_KEYS.maxOutputTokens, config.maxOutputTokens],
    [PREFERENCE_KEYS.compactKeepTokens, config.compactKeepTokens],
    [PREFERENCE_KEYS.compactThreshold, config.compactThreshold],
  ] as const) {
    if (value === undefined)
      delete preferences[key]
    else
      preferences[key] = String(value)
  }
  if (config.autoCompact === undefined)
    delete preferences[PREFERENCE_KEYS.autoCompact]
  else
    preferences[PREFERENCE_KEYS.autoCompact] = config.autoCompact ? '1' : '0'
}

function clearConfig(store: LocalStore, provider: AiProvider): Promise<AiConfigDto> {
  return store.update((state) => {
    state.preferences[PREFERENCE_KEYS.provider] = provider
    state.preferences[PREFERENCE_KEYS.baseUrl] = ''
    state.preferences[PREFERENCE_KEYS.apiKey] = ''
    state.preferences[PREFERENCE_KEYS.model] = ''
    for (const key of [
      PREFERENCE_KEYS.contextWindow,
      PREFERENCE_KEYS.maxOutputTokens,
      PREFERENCE_KEYS.autoCompact,
      PREFERENCE_KEYS.compactKeepTokens,
      PREFERENCE_KEYS.compactThreshold,
    ])
      delete state.preferences[key]
    return {
      provider,
      baseUrl: '',
      apiKey: '',
      model: '',
    }
  })
}

export async function saveAiConfig(store: LocalStore, input: AiConfigUpdateInput): Promise<AiConfigDto> {
  if (
    input
    && typeof input === 'object'
    && isAiProvider(input.provider)
    && isEmptyField(input.baseUrl)
    && isEmptyField(input.apiKey)
    && isEmptyField(input.model)
  ) {
    return clearConfig(store, input.provider)
  }
  const config = assertValidConfig(input)
  await verifyAiConfig(config)
  return store.update((state) => {
    state.preferences[PREFERENCE_KEYS.provider] = config.provider
    state.preferences[PREFERENCE_KEYS.baseUrl] = config.baseUrl
    state.preferences[PREFERENCE_KEYS.apiKey] = config.apiKey
    state.preferences[PREFERENCE_KEYS.model] = config.model
    writeBudgetPreferences(state.preferences, config)
    return config
  })
}
