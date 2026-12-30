/**
 * Domain failures carry a stable error name plus structured details for the renderer.
 *
 * Main throws them; the IPC wrapper turns them into the ApiResult failure shape, and anything else
 * becomes INTERNAL_ERROR after being logged, so unhandled bugs never leak stack traces over IPC.
 */

import type { ApiErrorName, ApiErrorPayload } from '@shared/types'
import { apiErrorMessage } from '@shared/utils/api-errors'

export class DomainError extends Error {
  readonly apiName: ApiErrorName
  readonly details: Record<string, unknown>

  constructor(apiName: ApiErrorName, details: Record<string, unknown> = {}) {
    super(apiErrorMessage(apiName))
    this.name = 'DomainError'
    this.apiName = apiName
    this.details = details
  }
}

export function toApiErrorPayload(cause: unknown): ApiErrorPayload {
  if (cause instanceof DomainError) {
    return Object.keys(cause.details).length > 0
      ? { name: cause.apiName, message: cause.message, details: cause.details }
      : { name: cause.apiName, message: cause.message }
  }
  console.error('[ipc] 未预期的错误：', cause)
  return {
    name: 'INTERNAL_ERROR',
    message: apiErrorMessage('INTERNAL_ERROR'),
  }
}
