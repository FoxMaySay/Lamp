/**
 * Result envelope shared by every IPC method and the error names the UI branches on.
 *
 * Failures carry a stable `name` and a human-readable `message`; the renderer maps the name to
 * localized copy, so main may change the message without breaking any UI decision.
 */

export type ApiErrorName
  = | 'INVALID_SCRIPT_INPUT'
    | 'INVALID_SCRIPT_KIND'
    | 'INVALID_SCRIPT_EXPORT_FORMAT'
    | 'SCRIPT_NOT_FOUND'
    | 'SCRIPT_NAME_REQUIRED'
    | 'SCRIPT_NAME_TOO_LONG'
    | 'SCRIPT_NAME_SYMBOLS_ONLY'
    | 'SCRIPT_SCENE_NOT_FOUND'
    | 'SCRIPT_TEXT_REQUIRED'
    | 'SCRIPT_TEXT_TOO_LONG'
    | 'SCRIPT_SCENE_ORDER_CONFLICT'
    | 'SCRIPT_CHARACTER_NOT_FOUND'
    | 'SCRIPT_STORYBOARD_NOT_FOUND'
    | 'SCRIPT_EXPORT_EMPTY'
    | 'STORE_WRITE_FAILED'
    | 'EXPORT_PDF_FAILED'
    | 'INVALID_PROFILE_INPUT'
    | 'INVALID_SKILL_INPUT'
    | 'SKILL_NOT_FOUND'
    | 'SKILL_NAME_CONFLICT'
    | 'SKILL_CORE_PROTECTED'
    | 'INVALID_SECURITY_INPUT'
    | 'INVALID_SETTINGS_INPUT'
    | 'INTERNAL_ERROR'

export interface ApiErrorPayload {
  name: ApiErrorName
  message: string
  details?: Record<string, unknown>
}

export type ApiResult<T>
  = | { ok: true, data: T }
    | { ok: false, error: ApiErrorPayload }
