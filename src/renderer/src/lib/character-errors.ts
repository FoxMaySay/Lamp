/**
 * Shared error-name mapping for character forms: required/too-long script errors resolve to the
 * caller's localized copy, everything else falls back to the form's generic save error.
 */

import { ApiError } from '@renderer/lib/api'

export interface CharacterErrorCopy {
  required: string
  tooLong: string
  fallback: string
}

export function characterSaveError(cause: unknown, copy: CharacterErrorCopy): string {
  if (cause instanceof ApiError) {
    if (cause.name === 'SCRIPT_TEXT_REQUIRED') {
      return copy.required
    }
    if (cause.name === 'SCRIPT_TEXT_TOO_LONG') {
      return copy.tooLong
    }
  }
  return copy.fallback
}
