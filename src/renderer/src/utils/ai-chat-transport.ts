/**
 * The single place that knows where AI replies come from.
 *
 * The panel, state machine and storage only speak `ScriptAiStreamEvent`; today the source is the
 * main process, which streams chunks back over IPC as `ai:chat-event` frames. Event names are mapped
 * onto localized error keys here so no component knows registry names.
 */

import type { ScriptAiRequest, ScriptAiStreamEvent, ScriptAiTransport } from '@renderer/types/script-ai'
import type { AiChatEvent } from '@shared/types/ai'
import { ApiError, call } from '@renderer/lib/api'
import { uuid7 } from '@shared/utils/uuid7'

export function isScriptAiAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export function isScriptAiErrorNamed(error: unknown, name: string): boolean {
  return (error as { data?: { name?: unknown } } | null)?.data?.name === name
}

const ERROR_KEYS: Record<string, string> = {
  AI_NOT_CONFIGURED: 'script.editor.ai.errorNotConfigured',
  AI_RATE_LIMITED: 'script.editor.ai.errorRateLimited',
  AI_TIMEOUT: 'script.editor.ai.errorTimeout',
  AI_UPSTREAM_ERROR: 'script.editor.ai.errorUpstream',
  AI_INPUT_TOO_LONG: 'script.editor.ai.errorTooLong',
  AI_OUTPUT_INVALID: 'script.editor.ai.errorOutputInvalid',
  SCRIPT_AI_EDIT_STALE: 'script.editor.ai.proposal.stale',
  SCRIPT_AI_SELECTION_REQUIRED: 'script.editor.ai.proposal.selectionRequired',
}

export function scriptAiErrorKey(error: unknown): string {
  const name = (error as { data?: { name?: unknown } } | null)?.data?.name
  return typeof name === 'string' && ERROR_KEYS[name]
    ? ERROR_KEYS[name]
    : 'script.editor.ai.errorMessage'
}

function abortError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError')
}

type InboxItem
  = | { kind: 'event', event: ScriptAiStreamEvent }
    | { kind: 'error', error: unknown }
    | { kind: 'end' }
    | { kind: 'abort' }

function createIpcScriptAiTransport(): ScriptAiTransport {
  return {
    async* stream(request: ScriptAiRequest, signal: AbortSignal): AsyncIterable<ScriptAiStreamEvent> {
      const runId = uuid7()
      const inbox: InboxItem[] = []
      let wake: (() => void) | null = null
      let closed = false

      const push = (item: InboxItem): void => {
        if (closed)
          return
        inbox.push(item)
        wake?.()
        wake = null
      }

      const off = window.api.ai.chat.onEvent((event: AiChatEvent) => {
        if (event.runId !== runId)
          return
        if (event.type === 'error') {
          push({
            kind: 'error',
            error: new ApiError({
              name: event.name,
              message: event.message,
            }),
          })
          return
        }
        if (event.type === 'done') {
          push({ kind: 'end' })
          return
        }
        if (event.type === 'delta') {
          push({
            kind: 'event',
            event: { type: 'delta', text: event.text },
          })
          return
        }
        push({
          kind: 'event',
          event: { type: 'proposal', proposal: event.proposal },
        })
      })

      const onAbort = (): void => {
        if (closed)
          return
        void window.api.ai.chat.abort(runId).catch(() => {})
        push({ kind: 'abort' })
      }
      signal.addEventListener('abort', onAbort)

      try {
        try {
          await call(window.api.ai.chat.start({ ...request, runId }))
        }
        catch (error) {
          if (signal.aborted)
            throw abortError()
          throw error
        }
        if (signal.aborted) {
          await window.api.ai.chat.abort(runId).catch(() => {})
          throw abortError()
        }

        while (true) {
          if (inbox.length === 0) {
            if (signal.aborted)
              throw abortError()
            await new Promise<void>((resolve) => {
              wake = resolve
            })
          }
          const item = inbox.shift()
          if (!item)
            continue
          if (item.kind === 'abort')
            throw abortError()
          if (item.kind === 'error')
            throw item.error
          if (item.kind === 'end')
            return
          yield item.event
          if (item.event.type === 'done')
            return
        }
      }
      finally {
        closed = true
        signal.removeEventListener('abort', onAbort)
        off()
      }
    },
  }
}

export function createScriptAiTransport(): ScriptAiTransport {
  return createIpcScriptAiTransport()
}
