/**
 * Structured result shared by every IPC handler and the preload bridge.
 *
 * The renderer branches on `ok` instead of parsing rejected promises.
 */

export type ApiErrorName = 'INTERNAL_ERROR'

export interface ApiError {
  name: ApiErrorName
  message: string
}

export type ApiResult<T>
  = | { ok: true, data: T }
    | { ok: false, error: ApiError }
