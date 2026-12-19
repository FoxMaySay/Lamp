/**
 * Renderer-side types of the right-rail AI chat: UI state (messages, conversations, proposals,
 * queue) projected from the main-process session engine.
 *
 * Wire DTOs live in `@shared/types/ai`; this file re-exports them and adds only renderer-local
 * fields such as the localized error key rendered in the message bubble.
 */

import type { ScriptBlock } from '@shared/types'
import type {
  ScriptAiCompactionDto,
  ScriptAiMessageDto,
  ScriptAiProposalDto,
  ScriptAiSkillUse,
} from '@shared/types/ai'
import type { Ref } from 'vue'

export type {
  AiChatEvent,
  AiChatSkillRef,
  ScriptAiCalledSkill,
  ScriptAiCompactionDto,
  ScriptAiContextDto,
  ScriptAiContextTokensDto,
  ScriptAiMessageStatus,
  ScriptAiProposalMode,
  ScriptAiProposalStatus,
  ScriptAiRef,
  ScriptAiReferenceCandidate,
  ScriptAiRefKind,
  ScriptAiRetryMode,
  ScriptAiRole,
  ScriptAiSkillUse,
  ScriptAiUsageDto,
} from '@shared/types/ai'

export type ScriptAiProposal = ScriptAiProposalDto

export interface ScriptAiMessage extends Omit<ScriptAiMessageDto, 'proposal'> {
  createdAt: string
  updatedAt: string
  proposal?: ScriptAiProposal
  errorKey?: string
  retrying?: {
    attempt: number
    maxRetries: number
  }
}

export type ScriptAiCompaction = ScriptAiCompactionDto

export interface ScriptAiConversation {
  id: string
  scriptId: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ScriptAiMessage[]
  compactions: ScriptAiCompaction[]
  activeRunId: string | null
}

export interface ScriptAiSceneContext {
  sceneId: string | null
  selectionBlockIds: string[]
}

export interface ScriptAiQueuedMessage {
  id: string
  text: string
  skills: ScriptAiSkillUse[]
}

export type ScriptAiSendFailure = 'empty' | 'busy' | 'no-editor' | 'no-scene' | 'scene-missing' | 'not-configured' | 'too-long' | 'session-missing' | 'invalid' | 'skill-too-long' | 'skill-missing' | 'flush-failed' | 'failed'

export type ScriptAiCompactFailure = 'empty' | 'busy' | 'not-configured' | 'failed'

export type ScriptAiCompactResult = { ok: true, compacted: boolean } | { ok: false, reason: ScriptAiCompactFailure }

export type ScriptAiApplyFailure = 'stale' | 'empty' | 'busy' | 'wrong-scene' | 'failed'

export type ScriptAiApplyResult = { ok: true } | { ok: false, reason: ScriptAiApplyFailure }

export type ScriptAiUndoFailure = 'empty' | 'busy' | 'wrong-scene' | 'stale' | 'failed'

export type ScriptAiUndoResult = { ok: true } | { ok: false, reason: ScriptAiUndoFailure }

export interface ScriptAiEditorHandle {
  flush: () => Promise<void>
  readAiContext: () => ScriptAiSceneContext
  replaceSceneBlocks: (blocks: ScriptBlock[]) => void
}

export interface ScriptAiScope {
  sceneId: string | null
  sceneTitle: string
  hasSelection: boolean
}

export interface ScriptAiBridge {
  scope: Readonly<Ref<ScriptAiScope>>
  register: (handle: ScriptAiEditorHandle) => void
  unregister: () => void
  syncScope: (scope: ScriptAiScope) => void
  readContext: () => ScriptAiSceneContext | null
  flush: () => Promise<void>
  replaceSceneBlocks: (blocks: ScriptBlock[]) => void
}
