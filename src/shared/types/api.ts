/**
 * Result envelope shared by every IPC method and the error names the UI branches on.
 *
 * Failures carry a stable `name` and a human-readable `message`; the renderer maps the name to
 * localized copy, so main may change the message without breaking any UI decision.
 */

export type ApiErrorName
  = | 'INVALID_NOTE_INPUT'
    | 'NOTE_NOT_FOUND'
    | 'INVALID_TASK_INPUT'
    | 'TASK_NOT_FOUND'
    | 'INVALID_PROJECT_INPUT'
    | 'PROJECT_NOT_FOUND'
    | 'INVALID_SETTINGS_INPUT'
    | 'STORE_WRITE_FAILED'
    | 'INTERNAL_ERROR'

export interface ApiErrorPayload {
  name: ApiErrorName
  message: string
  details?: Record<string, unknown>
}

export type ApiResult<T>
  = | { ok: true, data: T }
    | { ok: false, error: ApiErrorPayload }
