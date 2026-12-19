/**
 * AI domain contract shared by main, preload and renderer: provider config, persistent session
 * entities, chat send/attach payloads, sequenced run events and edit DTOs.
 *
 * Main owns the conversation store; the renderer sends only the current turn and follows one run
 * through snapshot + `seq`-ordered events.
 */

import type { ApiErrorName } from './api'
import type { ScriptBlock, ScriptSceneDto } from './script'

export const AI_PROVIDERS = ['openai', 'anthropic'] as const

export type AiProvider = (typeof AI_PROVIDERS)[number]

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === 'string' && (AI_PROVIDERS as readonly string[]).includes(value)
}

export const AI_CONFIG_LIMITS = {
  baseUrlMaxLength: 500,
  apiKeyMaxLength: 500,
  modelMaxLength: 120,
} as const

export const AI_BUDGET_LIMITS = {
  contextWindowMin: 4096,
  contextWindowMax: 2_000_000,
  maxOutputTokensMin: 256,
  maxOutputTokensMax: 64_000,
  compactKeepTokensMin: 2000,
  compactKeepTokensMax: 200_000,
  compactThresholdMin: 50,
  compactThresholdMax: 95,
  defaultCompactThreshold: 80,
  defaultCompactKeepTokens: 15_000,
} as const

export const AI_CONVERSATION_TITLE_MAX_LENGTH = 60
export const AI_CHAT_MESSAGE_MAX_LENGTH = 8000
export const AI_CHAT_SKILLS_MAX = 12
export const AI_CHAT_SKILL_ARGS_MAX_LENGTH = 2000
export const AI_CHAT_SELECTION_MAX = 200
export const AI_CHAT_REFS_MAX = 20
export const AI_BLOCK_ID_MAX_LENGTH = 64
export const AI_RUN_ID_MAX_LENGTH = 100
export const AI_SESSION_ID_MAX_LENGTH = 100

export interface AiConfigDto {
  provider: AiProvider
  baseUrl: string
  apiKey: string
  model: string
  /** User override for the model context window; omitted means looked up by model name. */
  contextWindow?: number
  /** User override for the max output tokens per request; omitted means looked up by model name. */
  maxOutputTokens?: number
  /** Whether the runner may auto-compact context near the window limit (default on). */
  autoCompact?: boolean
  /** Tokens of recent history kept verbatim when compacting. */
  compactKeepTokens?: number
  /** Percentage of the window at which auto compaction triggers (default 80). */
  compactThreshold?: number
}

export type AiConfigUpdateInput = AiConfigDto

export type ScriptAiRole = 'user' | 'assistant'

export type ScriptAiProposalMode = 'append' | 'replace'

export type ScriptAiMessageStatus = 'queued' | 'streaming' | 'interrupted' | 'done' | 'aborted' | 'error'

export type ScriptAiProposalStatus = 'pending' | 'applied' | 'undone' | 'dismissed' | 'stale'

export type ScriptAiRunStatus = 'running' | 'done' | 'aborted' | 'error' | 'interrupted'

export type ScriptAiRetryMode = 'regenerate' | 'continue'

export interface AiChatSkillRef {
  id: string
  args?: string
}

export interface ScriptAiSkillUse {
  id: string
  handle: string
  label: string
  args?: string
  expanded: string
}

export interface ScriptAiCalledSkill {
  handle: string
  label: string
}

export const AI_REF_KINDS = [
  'scene',
  'character',
  'prop',
  'storyboard',
  'outline',
] as const

export type ScriptAiRefKind = (typeof AI_REF_KINDS)[number]

export function isScriptAiRefKind(value: unknown): value is ScriptAiRefKind {
  return typeof value === 'string' && (AI_REF_KINDS as readonly string[]).includes(value)
}

export interface ScriptAiRef {
  kind: ScriptAiRefKind
  id: string
  label?: string
}

export interface ScriptAiReferenceCandidate {
  kind: ScriptAiRefKind
  id: string
  label: string
  hint?: string
}

export interface ScriptAiContextTokensDto {
  system: number
  memory: number
  context: number
  history: number
  skills: number
  total: number
  window: number
}

export interface ScriptAiContextDto {
  sceneId?: string | null
  sceneTitle?: string
  selectionBlockIds?: string[]
  baseRevision?: string
  refs?: ScriptAiRef[]
  truncated?: boolean
  omittedBlocks?: number
  tokens?: ScriptAiContextTokensDto
  continuedFrom?: string
  calledSkills?: ScriptAiCalledSkill[]
}

export interface ScriptAiUsageDto {
  inputTokens?: number
  outputTokens?: number
  /** Total prompt tokens including cache reads and writes (provider-normalized). */
  promptTokens?: number
  totalTokens?: number
  cachedTokens?: number
  cacheCreationTokens?: number
  retryCount?: number
}

export interface ScriptAiCompactionDto {
  id: string
  conversationId: string
  throughMessageId: string
  summary: string
  instructions: string
  tokensBefore: number
  tokensAfter: number
  createdAt: string
}

export interface ScriptAiProposalDto {
  id: string
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
  targetBlockIds: string[]
  sceneId: string
  status: ScriptAiProposalStatus
  applyId?: string
}

export interface ScriptAiMessageDto {
  id: string
  conversationId: string
  role: ScriptAiRole
  content: string
  status: ScriptAiMessageStatus
  replyToId?: string
  errorName?: string
  skills?: ScriptAiSkillUse[]
  proposal?: ScriptAiProposalDto
  usage?: ScriptAiUsageDto
  context?: ScriptAiContextDto
  createdAt: string
  updatedAt: string
}

export interface ScriptAiConversationDto {
  id: string
  scriptId: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ScriptAiMessageDto[]
  compactions: ScriptAiCompactionDto[]
  activeRunId: string | null
}

export interface AiChatSendInput {
  conversationId?: string
  scriptId: string
  sceneId: string
  text: string
  skillRefs: AiChatSkillRef[]
  selectionBlockIds: string[]
  refs?: ScriptAiRef[]
}

export interface AiChatSendResult {
  conversationId: string
  userMessageId: string
  assistantMessageId: string
  runId: string
}

export interface AiChatAttachInput {
  runId?: string
  conversationId?: string
  lastSeq?: number
}

export interface AiChatSnapshot {
  content: string
  status: ScriptAiMessageStatus
  seq: number
  errorName?: string
  proposal?: ScriptAiProposalDto
  usage?: ScriptAiUsageDto
  context?: ScriptAiContextDto
  calledSkills?: ScriptAiCalledSkill[]
}

export interface AiChatAttachResult {
  runId: string | null
  conversationId: string
  messageId: string
  snapshot: AiChatSnapshot
  running: boolean
  replay?: AiChatEvent[]
}

export interface AiChatRetryInput {
  conversationId: string
  messageId: string
  mode?: ScriptAiRetryMode
}

export interface AiChatRetryResult {
  runId: string
  conversationId: string
  messageId: string
}

export interface AiChatStopInput {
  runId?: string
  conversationId?: string
}

export interface AiChatQueueInput {
  conversationId: string
  scriptId: string
  sceneId: string
  text: string
  skillRefs: AiChatSkillRef[]
  selectionBlockIds: string[]
  refs?: ScriptAiRef[]
}

export interface AiChatQueueResult {
  conversationId: string
  userMessageId: string
}

export interface AiChatCancelQueuedInput {
  conversationId: string
  messageId: string
}

export interface AiChatDrainQueueInput {
  conversationId: string
}

export interface AiChatDrainQueueResult {
  runId: string | null
}

export interface AiChatCompactInput {
  conversationId: string
  instructions?: string
}

export interface AiChatCompactResult {
  compaction: ScriptAiCompactionDto | null
}

export interface AiChatEventBase {
  runId: string
  conversationId: string
  messageId: string
  seq: number
}

export type AiChatEvent
  = | AiChatEventBase & { type: 'delta', text: string }
    | AiChatEventBase & { type: 'proposal', proposal: ScriptAiProposalDto }
    | AiChatEventBase & { type: 'status', status: ScriptAiMessageStatus }
    | AiChatEventBase & { type: 'usage', usage: ScriptAiUsageDto }
    | AiChatEventBase & { type: 'skill', handle: string, label?: string }
    | AiChatEventBase & { type: 'retry', attempt: number, maxRetries: number, delayMs: number }
    | AiChatEventBase & { type: 'compaction', compaction: ScriptAiCompactionDto }
    | AiChatEventBase & { type: 'compacting', active: boolean }
    | AiChatEventBase & { type: 'done' }
    | AiChatEventBase & { type: 'error', name: ApiErrorName, message: string }

export interface AiLegacyProposalInput {
  id: string
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
  targetBlockIds: string[]
  sceneId: string | null
  status: ScriptAiProposalStatus
  applyId?: string
}

export interface AiLegacyMessageInput {
  id: string
  role: ScriptAiRole
  content: string
  createdAt: number
  status: ScriptAiMessageStatus
  replyTo?: string
  skills?: ScriptAiSkillUse[]
  proposal?: AiLegacyProposalInput
  errorKey?: string
}

export interface AiLegacyConversationInput {
  id: string
  title: string
  sceneId: string | null
  createdAt: number
  updatedAt: number
  messages: AiLegacyMessageInput[]
}

export interface AiSessionsImportLegacyInput {
  scriptId: string
  conversations: AiLegacyConversationInput[]
}

export type ScriptAiEditStatus = 'pending' | 'applied' | 'discarded' | 'stale' | 'reverted'

export interface ScriptAiEditDto {
  id: string
  sceneId: string
  messageId: string | null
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
