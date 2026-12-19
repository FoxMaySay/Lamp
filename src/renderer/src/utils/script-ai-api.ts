/**
 * Client for the main-process AI session endpoints: conversation CRUD, sending/attaching/stopping
 * a run and proposal apply/revert/discard.
 *
 * Every call goes through the typed preload bridge and unwraps ApiResult; the composable owns the
 * renderer projection, so this file stays a thin transport wrapper.
 */

import type {
  AiChatAttachInput,
  AiChatAttachResult,
  AiChatCancelQueuedInput,
  AiChatCompactInput,
  AiChatCompactResult,
  AiChatDrainQueueInput,
  AiChatDrainQueueResult,
  AiChatQueueInput,
  AiChatQueueResult,
  AiChatRetryInput,
  AiChatRetryResult,
  AiChatSendInput,
  AiChatSendResult,
  AiChatStopInput,
  AiSessionsImportLegacyInput,
  ScriptAiConversationDto,
  ScriptAiEditDto,
  ScriptAiEditResultDto,
  ScriptAiReferenceCandidate,
} from '@shared/types'
import { call } from '@renderer/lib/api'

export function createScriptAiClient() {
  return {
    sessions: {
      list: (scriptId: string): Promise<ScriptAiConversationDto[]> =>
        call(window.api.ai.sessions.list(scriptId)),
      get: (conversationId: string): Promise<ScriptAiConversationDto> =>
        call(window.api.ai.sessions.get(conversationId)),
      create: (scriptId: string, title?: string): Promise<ScriptAiConversationDto> =>
        call(window.api.ai.sessions.create(scriptId, title)),
      rename: (conversationId: string, title: string): Promise<ScriptAiConversationDto> =>
        call(window.api.ai.sessions.rename(conversationId, title)),
      remove: (conversationId: string): Promise<null> =>
        call(window.api.ai.sessions.remove(conversationId)),
      importLegacy: (input: AiSessionsImportLegacyInput): Promise<ScriptAiConversationDto[]> =>
        call(window.api.ai.sessions.importLegacy(input)),
    },
    context: {
      references: (scriptId: string): Promise<ScriptAiReferenceCandidate[]> =>
        call(window.api.ai.context.references(scriptId)),
    },
    chat: {
      send: (input: AiChatSendInput): Promise<AiChatSendResult> =>
        call(window.api.ai.chat.send(input)),
      queue: (input: AiChatQueueInput): Promise<AiChatQueueResult> =>
        call(window.api.ai.chat.queue(input)),
      cancelQueued: (input: AiChatCancelQueuedInput): Promise<null> =>
        call(window.api.ai.chat.cancelQueued(input)),
      drainQueue: (input: AiChatDrainQueueInput): Promise<AiChatDrainQueueResult> =>
        call(window.api.ai.chat.drainQueue(input)),
      attach: (input: AiChatAttachInput): Promise<AiChatAttachResult | null> =>
        call(window.api.ai.chat.attach(input)),
      stop: (input: AiChatStopInput): Promise<null> =>
        call(window.api.ai.chat.stop(input)),
      retry: (input: AiChatRetryInput): Promise<AiChatRetryResult> =>
        call(window.api.ai.chat.retry(input)),
      compact: (input: AiChatCompactInput): Promise<AiChatCompactResult> =>
        call(window.api.ai.chat.compact(input)),
    },
    edits: {
      apply: (scriptId: string, editId: string): Promise<ScriptAiEditResultDto> =>
        call(window.api.ai.edits.apply(scriptId, editId)),
      revert: (scriptId: string, editId: string): Promise<ScriptAiEditResultDto> =>
        call(window.api.ai.edits.revert(scriptId, editId)),
      discard: (scriptId: string, editId: string): Promise<ScriptAiEditDto> =>
        call(window.api.ai.edits.discard(scriptId, editId)),
    },
  }
}
