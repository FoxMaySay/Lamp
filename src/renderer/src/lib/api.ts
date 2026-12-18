/**
 * IPC call helper: unwrap ApiResult and throw ApiError on failure.
 *
 * ApiError carries the payload on `.data` and copies the error name onto `.name`, so call sites
 * ported from the web app keep branching on `cause.data.name` while new code can compare `name`.
 */

import type { ApiErrorName, ApiResult } from '@shared/types'

export interface ApiErrorData {
  name: ApiErrorName
  message: string
  details?: Record<string, unknown>
}

export class ApiError extends Error {
  readonly data: ApiErrorData

  constructor(payload: ApiErrorData) {
    super(payload.message)
    this.name = payload.name
    this.data = payload
  }
}

export async function call<T>(result: Promise<ApiResult<T>>): Promise<T> {
  const resolved = await result
  if (!resolved.ok) {
    throw new ApiError(resolved.error)
  }
  return resolved.data
}
