/**
 * Local AI endpoint settings: provider type, request URL, API key and model stored in app_preferences.
 *
 * All requests run in the main process, so the config lives here rather than in renderer storage.
 * A partial configuration reads back as an empty config; chat turns refuse to start until all four
 * fields are present. Saving a full config verifies it against the upstream endpoint before persisting.
 */

import type { AiConfigDto, AiConfigUpdateInput, AiProvider } from '@shared/types'
import type { LocalStore } from '../data/store'
import { AI_CONFIG_LIMITS, isAiProvider } from '@shared/types'
import { verifyAiConfig } from './ai-client'
import { DomainError } from './errors'

const PREFERENCE_KEYS = {
  provider: 'ai.provider',
  baseUrl: 'ai.baseUrl',
  apiKey: 'ai.apiKey',
  model: 'ai.model',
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

export function configFromPreferences(preferences: Record<string, string>): AiConfigDto {
  const rawProvider = preferences[PREFERENCE_KEYS.provider]
  return {
    provider: isAiProvider(rawProvider)
      ? rawProvider
      : 'openai',
    baseUrl: preferences[PREFERENCE_KEYS.baseUrl] ?? '',
    apiKey: preferences[PREFERENCE_KEYS.apiKey] ?? '',
    model: preferences[PREFERENCE_KEYS.model] ?? '',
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

  return { provider, baseUrl, apiKey, model }
}

function clearConfig(store: LocalStore, provider: AiProvider): Promise<AiConfigDto> {
  return store.update((state) => {
    state.preferences[PREFERENCE_KEYS.provider] = provider
    state.preferences[PREFERENCE_KEYS.baseUrl] = ''
    state.preferences[PREFERENCE_KEYS.apiKey] = ''
    state.preferences[PREFERENCE_KEYS.model] = ''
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
    return config
  })
}
