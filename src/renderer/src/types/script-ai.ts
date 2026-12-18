/**
 * Renderer-side types of the right-rail AI chat: UI state (messages, conversations, proposals,
 * queue) on top of the shared wire contract.
 *
 * Request/event/edit shapes live in `@shared/types/ai` because main imports them too; this file
 * re-exports them and adds only what exists after a reply arrives.
 */

import type { ScriptBlock } from '@shared/types'
import type {
  ScriptAiEditResultDto,
  ScriptAiProposalMode,
  ScriptAiRequest,
  ScriptAiRole,
  ScriptAiSkillSnapshot,
  ScriptAiStreamEvent,
} from '@shared/types/ai'
import type { Ref } from 'vue'

export type {
  ScriptAiChatBody,
  ScriptAiEditResultDto,
  ScriptAiProposalDraft,
  ScriptAiRequest,
  ScriptAiSkillSnapshot,
  ScriptAiStreamEvent,
} from '@shared/types/ai'

export type ScriptAiMessageStatus = 'streaming' | 'done' | 'error' | 'aborted'

export interface ScriptAiTransport {
  stream: (request: ScriptAiRequest, signal: AbortSignal) => AsyncIterable<ScriptAiStreamEvent>
}

export interface ScriptAiEditsClient {
  apply: (scriptId: string, editId: string) => Promise<ScriptAiEditResultDto>
  revert: (scriptId: string, editId: string) => Promise<ScriptAiEditResultDto>
  discard: (scriptId: string, editId: string) => Promise<unknown>
}

export type ScriptAiProposalStatus = 'pending' | 'applied' | 'undone' | 'dismissed' | 'stale'

export interface ScriptAiProposal {
  id: string
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
  targetBlockIds: string[]
  sceneId: string | null
  status: ScriptAiProposalStatus
  applyId?: string
}

export interface ScriptAiMessage {
  id: string
  role: ScriptAiRole
  content: string
  createdAt: number
  status: ScriptAiMessageStatus
  replyTo?: string
  skills?: ScriptAiSkillSnapshot[]
  proposal?: ScriptAiProposal
  errorKey?: string
}

export interface ScriptAiConversation {
  id: string
  title: string
  sceneId: string | null
  createdAt: number
  updatedAt: number
  messages: ScriptAiMessage[]
}

export interface ScriptAiStore {
  version: 1
  activeId: string | null
  conversations: ScriptAiConversation[]
}

export interface ScriptAiSceneContext {
  sceneId: string | null
  selectionBlockIds: string[]
}

export interface ScriptAiQueuedMessage {
  id: string
  text: string
  skills: ScriptAiSkillSnapshot[]
}

export type ScriptAiSendFailure = 'empty' | 'busy' | 'no-editor' | 'no-scene'

export type ScriptAiApplyFailure = 'stale' | 'empty' | 'busy' | 'wrong-scene' | 'failed'

export type ScriptAiApplyResult = { ok: true } | { ok: false, reason: ScriptAiApplyFailure }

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
