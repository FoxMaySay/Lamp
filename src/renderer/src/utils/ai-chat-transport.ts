/**
 * Renderer-side AI transport helpers: map error names to localized keys and subscribe to sequenced
 * run events from the main-process session engine.
 *
 * The panel projects state from snapshots plus `seq`-ordered events; this helper only owns the
 * event subscription and error-key lookup so components never know registry names.
 */

import type { AiChatEvent } from '@shared/types/ai'

const ERROR_KEYS: Record<string, string> = {
  AI_NOT_CONFIGURED: 'script.editor.ai.errorNotConfigured',
  AI_RATE_LIMITED: 'script.editor.ai.errorRateLimited',
  AI_TIMEOUT: 'script.editor.ai.errorTimeout',
  AI_UPSTREAM_ERROR: 'script.editor.ai.errorUpstream',
  AI_CONTEXT_OVERFLOW: 'script.editor.ai.errorContextOverflow',
  AI_COMPACTION_FAILED: 'script.editor.ai.errorCompactionFailed',
  AI_INPUT_TOO_LONG: 'script.editor.ai.errorTooLong',
  AI_OUTPUT_INVALID: 'script.editor.ai.errorOutputInvalid',
  AI_SKILL_EXPANDED_TOO_LONG: 'script.editor.ai.errorSkillTooLong',
  SKILL_NOT_FOUND: 'script.editor.ai.errorSkillMissing',
  AI_SESSION_NOT_FOUND: 'script.editor.ai.errorSessionMissing',
  AI_CHAT_BUSY: 'script.editor.ai.errorBusy',
  SCRIPT_AI_EDIT_STALE: 'script.editor.ai.proposal.stale',
  SCRIPT_AI_SELECTION_REQUIRED: 'script.editor.ai.proposal.selectionRequired',
  SCRIPT_SCENE_NOT_FOUND: 'script.editor.ai.errorSceneMissing',
  INVALID_AI_INPUT: 'script.editor.ai.errorRequestInvalid',
}

export function scriptAiErrorName(error: unknown): string | undefined {
  const data = (error as { data?: { name?: unknown } } | null)?.data
  if (typeof data?.name === 'string')
    return data.name
  return error instanceof Error
    ? error.name
    : undefined
}

export function scriptAiErrorKeyByName(name: string | undefined): string {
  const key = name ? ERROR_KEYS[name] : undefined
  return key ?? 'script.editor.ai.errorMessage'
}

export function subscribeAiChatEvents(listener: (event: AiChatEvent) => void): () => void {
  return window.api.ai.chat.onEvent(listener)
}
