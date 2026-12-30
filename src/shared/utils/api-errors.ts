/**
 * Messages for the shared error-name set.
 *
 * Main attaches the message to every failure payload; the renderer shows localized copy keyed by
 * the error name, so these strings are the fallback used in logs and unexpected paths.
 */

import type { ApiErrorName } from '../types/api'

export const API_ERROR_MESSAGES: Record<ApiErrorName, string> = {
  INVALID_NOTE_INPUT: '便签数据格式无效',
  NOTE_NOT_FOUND: '便签不存在',
  INVALID_TASK_INPUT: '任务数据格式无效',
  TASK_NOT_FOUND: '任务不存在',
  INVALID_PROJECT_INPUT: '项目数据格式无效',
  PROJECT_NOT_FOUND: '项目不存在',
  INVALID_SETTINGS_INPUT: '设置参数无效',
  STORE_WRITE_FAILED: '本地数据写入失败',
  INTERNAL_ERROR: '应用内部错误，请稍后重试',
}

export function apiErrorMessage(name: ApiErrorName): string {
  return API_ERROR_MESSAGES[name]
}
