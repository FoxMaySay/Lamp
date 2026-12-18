/**
 * AI domain contract shared by main, preload and renderer: provider config, chat request body,
 * stream events and edit DTOs.
 *
 * Chat runs in the main process against a user-configured endpoint, so this file also carries the
 * IPC payload shapes for starting and aborting a run and for receiving streamed events.
 */

import type { ApiErrorName } from './api'
import type { ScriptBlock, ScriptSceneDto } from './script'

export const AI_PROVIDERS = ['openai', 'anthropic', 'gemini'] as const

export type AiProvider = (typeof AI_PROVIDERS)[number]

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === 'string' && (AI_PROVIDERS as readonly string[]).includes(value)
}

export const AI_CONFIG_LIMITS = {
  baseUrlMaxLength: 500,
  apiKeyMaxLength: 500,
  modelMaxLength: 120,
} as const

export interface AiConfigDto {
  provider: AiProvider
  baseUrl: string
  apiKey: string
  model: string
}

export type AiConfigUpdateInput = AiConfigDto

export type ScriptAiRole = 'user' | 'assistant'

export type ScriptAiProposalMode = 'append' | 'replace'

export interface ScriptAiSkillSnapshot {
  id: string
  label: string
  handle: string
  prompt: string
}

export interface ScriptAiHistoryMessage {
  role: ScriptAiRole
  content: string
}

export interface ScriptAiChatBody {
  sceneId: string
  messages: ScriptAiHistoryMessage[]
  selectionBlockIds: string[]
  skills: ScriptAiSkillSnapshot[]
}

export interface ScriptAiRequest extends ScriptAiChatBody {
  scriptId: string
}

export interface ScriptAiProposalDraft {
  id: string
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
  targetBlockIds: string[]
}

export type ScriptAiStreamEvent
  = | { type: 'delta', text: string }
    | { type: 'proposal', proposal: ScriptAiProposalDraft }
    | { type: 'done' }

export type ScriptAiEditStatus = 'pending' | 'applied' | 'discarded' | 'stale' | 'reverted'

export interface ScriptAiEditDto {
  id: string
  sceneId: string
  status: ScriptAiEditStatus
  mode: ScriptAiProposalMode
  baseRevision: string
  targetBlockIds: string[]
  blocks: ScriptBlock[]
  createdAt: string
  decidedAt: string | null
}

export interface ScriptAiEditResultDto {
  edit: ScriptAiEditDto
  scene: ScriptSceneDto
}

export interface AiChatStartPayload extends ScriptAiRequest {
  runId: string
}

export interface AiChatStartResult {
  runId: string
}

export type AiChatEvent
  = | { runId: string, type: 'delta', text: string }
    | { runId: string, type: 'proposal', proposal: ScriptAiProposalDraft }
    | { runId: string, type: 'done' }
    | { runId: string, type: 'error', name: ApiErrorName, message: string }
