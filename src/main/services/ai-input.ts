/**
 * Boundary validation for AI chat payloads: narrows untyped IPC input into a validated turn.
 *
 * Limits mirror what the panel enforces; they exist so a malformed payload can never build an
 * unbounded prompt or crash the stream runner.
 */

import type {
  AiChatStartPayload,
  ScriptAiChatBody,
  ScriptAiHistoryMessage,
  ScriptAiSkillSnapshot,
} from '@shared/types'
import { DomainError } from './errors'

const HISTORY_MAX = 20
const MESSAGE_MAX_CHARS = 8000
const TOTAL_MAX_CHARS = 40_000
const SKILLS_MAX = 12
const SKILL_TEXT_MAX_CHARS = 240
const SELECTION_MAX = 200
const BLOCK_ID_MAX_CHARS = 64
const RUN_ID_MAX_CHARS = 100
const ID_MAX_CHARS = 64

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new DomainError('INVALID_AI_INPUT', { field })
  return value as Record<string, unknown>
}

function readId(value: unknown, field: string): string {
  if (typeof value !== 'string' || value === '' || value.length > ID_MAX_CHARS)
    throw new DomainError('INVALID_AI_INPUT', { field })
  return value
}

function readMessages(value: unknown): ScriptAiHistoryMessage[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new DomainError('INVALID_AI_INPUT', { field: 'messages' })
  if (value.length > HISTORY_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'messages', max: HISTORY_MAX })

  let total = 0
  const messages: ScriptAiHistoryMessage[] = []
  for (const item of value) {
    const record = asRecord(item, 'messages')
    const role = record.role
    const content = record.content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || content.trim() === '')
      throw new DomainError('INVALID_AI_INPUT', { field: 'messages' })
    if (content.length > MESSAGE_MAX_CHARS)
      throw new DomainError('AI_INPUT_TOO_LONG', { field: 'messages', max: MESSAGE_MAX_CHARS })

    total += content.length
    messages.push({ role, content })
  }

  if (total > TOTAL_MAX_CHARS)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'messages', max: TOTAL_MAX_CHARS })

  const last = messages[messages.length - 1]
  if (!last || last.role !== 'user')
    throw new DomainError('INVALID_AI_INPUT', { field: 'messages' })

  return messages
}

function readSkills(value: unknown): ScriptAiSkillSnapshot[] {
  if (value === undefined)
    return []
  if (!Array.isArray(value))
    throw new DomainError('INVALID_AI_INPUT', { field: 'skills' })
  if (value.length > SKILLS_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'skills', max: SKILLS_MAX })

  return value.map((item) => {
    const record = asRecord(item, 'skills')
    const fields = ['id', 'label', 'handle', 'prompt'] as const
    for (const field of fields) {
      if (typeof record[field] !== 'string')
        throw new DomainError('INVALID_AI_INPUT', { field: `skills.${field}` })
    }
    const prompt = record.prompt as string
    if (prompt.length > SKILL_TEXT_MAX_CHARS)
      throw new DomainError('AI_INPUT_TOO_LONG', { field: 'skills.prompt', max: SKILL_TEXT_MAX_CHARS })

    return {
      id: record.id as string,
      label: record.label as string,
      handle: record.handle as string,
      prompt,
    }
  })
}

function readSelection(value: unknown): string[] {
  if (value === undefined)
    return []
  if (!Array.isArray(value))
    throw new DomainError('INVALID_AI_INPUT', { field: 'selectionBlockIds' })
  if (value.length > SELECTION_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'selectionBlockIds', max: SELECTION_MAX })

  return value.map((item) => {
    if (typeof item !== 'string' || item === '' || item.length > BLOCK_ID_MAX_CHARS)
      throw new DomainError('INVALID_AI_INPUT', { field: 'selectionBlockIds' })
    return item
  })
}

export interface ParsedAiChatPayload {
  runId: string
  scriptId: string
  input: ScriptAiChatBody
}

export function parseAiChatPayload(payload: unknown): ParsedAiChatPayload {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw new DomainError('INVALID_AI_INPUT', { field: 'body' })
  const record = payload as Partial<AiChatStartPayload> & Record<string, unknown>

  if (typeof record.runId !== 'string' || record.runId === '' || record.runId.length > RUN_ID_MAX_CHARS)
    throw new DomainError('INVALID_AI_INPUT', { field: 'runId' })

  return {
    runId: record.runId,
    scriptId: readId(record.scriptId, 'scriptId'),
    input: {
      sceneId: readId(record.sceneId, 'sceneId'),
      messages: readMessages(record.messages),
      selectionBlockIds: readSelection(record.selectionBlockIds),
      skills: readSkills(record.skills),
    },
  }
}
