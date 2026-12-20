/**
 * Messages for the shared error-name set.
 *
 * Main attaches the message to every failure payload; the renderer shows localized copy keyed by
 * the error name, so these strings are the fallback used in logs and unexpected paths.
 */

import type { ApiErrorName } from '../types/api'

export const API_ERROR_MESSAGES: Record<ApiErrorName, string> = {
  INVALID_SCRIPT_INPUT: '剧本数据格式无效',
  INVALID_SCRIPT_KIND: '剧本类型无效',
  INVALID_SCRIPT_EXPORT_FORMAT: '导出格式无效',
  SCRIPT_NOT_FOUND: '剧本不存在或无权访问',
  SCRIPT_NAME_REQUIRED: '剧本名称不能为空',
  SCRIPT_NAME_TOO_LONG: '剧本名称长度超出上限',
  SCRIPT_NAME_SYMBOLS_ONLY: '剧本名称不能只包含符号',
  SCRIPT_SCENE_NOT_FOUND: '场次不存在',
  SCRIPT_TEXT_REQUIRED: '必填内容不能为空',
  SCRIPT_TEXT_TOO_LONG: '内容长度超出上限',
  SCRIPT_SCENE_ORDER_CONFLICT: '场次顺序已变化，请刷新后重试',
  SCRIPT_CHARACTER_NOT_FOUND: '人物不存在',
  SCRIPT_CHARACTER_HAS_DIALOGUE: '人物在剧本中仍有对话，无法移除',
  SCRIPT_LOCATION_NOT_FOUND: '地点不存在',
  SCRIPT_RELATION_NOT_FOUND: '人物关系不存在',
  SCRIPT_STORYBOARD_NOT_FOUND: '分镜不存在',
  SCRIPT_EXPORT_EMPTY: '所选剧集没有可导出的内容',
  STORE_WRITE_FAILED: '本地数据写入失败',
  EXPORT_PDF_FAILED: '生成 PDF 失败',
  INVALID_PROFILE_INPUT: '创作者资料格式无效',
  INVALID_SKILL_INPUT: '技能数据格式无效',
  SKILL_NOT_FOUND: '技能不存在',
  SKILL_NAME_CONFLICT: '已存在同名技能',
  SKILL_CORE_PROTECTED: '核心技能不能停用或卸载',
  INVALID_SECURITY_INPUT: '安全设置参数无效',
  INVALID_SETTINGS_INPUT: '设置参数无效',
  INVALID_AI_CONFIG: 'AI 接口配置无效',
  AI_NOT_CONFIGURED: 'AI 服务尚未配置',
  INVALID_AI_INPUT: 'AI 请求格式无效',
  AI_INPUT_TOO_LONG: 'AI 对话内容超出上限',
  AI_OUTPUT_INVALID: 'AI 返回结果无法解析',
  AI_SKILL_EXPANDED_TOO_LONG: '技能展开后的内容超出上限',
  AI_RATE_LIMITED: 'AI 接口调用过于频繁',
  AI_TIMEOUT: 'AI 请求超时',
  AI_UPSTREAM_ERROR: 'AI 服务暂时不可用',
  AI_CONTEXT_OVERFLOW: '上下文超出模型窗口，压缩后仍无法容纳',
  AI_COMPACTION_FAILED: '上下文压缩失败，历史对话未受影响',
  AI_SESSION_NOT_FOUND: 'AI 会话或消息不存在',
  AI_CHAT_BUSY: '该会话正在生成回复',
  SCRIPT_AI_EDIT_NOT_FOUND: 'AI 修改记录不存在',
  SCRIPT_AI_EDIT_DECIDED: 'AI 修改已处理',
  SCRIPT_AI_EDIT_STALE: '剧本内容已变化，请重新生成',
  SCRIPT_AI_SELECTION_REQUIRED: '改写前需要先选中剧本内容',
  NOTE_NOT_FOUND: '便签不存在',
  INTERNAL_ERROR: '应用内部错误，请稍后重试',
}

export function apiErrorMessage(name: ApiErrorName): string {
  return API_ERROR_MESSAGES[name]
}
