/**
 * Boundary validation for AI session and chat payloads: narrows untyped IPC input into validated
 * turns before the runner or session store touches the database.
 *
 * Limits mirror what the panel enforces; they exist so malformed payloads can never build an
 * unbounded prompt, write oversized rows or crash the stream runner.
 */

import type {
  AiChatAttachInput,
  AiChatCancelQueuedInput,
  AiChatCompactInput,
  AiChatDrainQueueInput,
  AiChatQueueInput,
  AiChatRetryInput,
  AiChatSendInput,
  AiChatSkillRef,
  AiChatStopInput,
  AiLegacyConversationInput,
  AiLegacyMessageInput,
  AiLegacyProposalInput,
  AiLegacySkillInput,
  AiSessionsImportLegacyInput,
  ScriptAiMessageStatus,
  ScriptAiProposalMode,
  ScriptAiProposalStatus,
  ScriptAiRef,
  ScriptAiRole,
  ScriptAiSkillUse,
  ScriptBlock,
  SkillsImportAiLegacyInput,
} from '@shared/types'
import {
  AI_BLOCK_ID_MAX_LENGTH,
  AI_CHAT_MESSAGE_MAX_LENGTH,
  AI_CHAT_REFS_MAX,
  AI_CHAT_SELECTION_MAX,
  AI_CHAT_SKILL_ARGS_MAX_LENGTH,
  AI_CHAT_SKILLS_MAX,
  AI_CONVERSATION_TITLE_MAX_LENGTH,
  AI_RUN_ID_MAX_LENGTH,
  AI_SESSION_ID_MAX_LENGTH,
  isScriptAiRefKind,
  isScriptBlockType,
  isShotType,
  SCRIPT_BLOCK_TEXT_MAX_LENGTH,
  SCRIPT_SCENE_BLOCK_MAX_COUNT,
} from '@shared/types'
import { DomainError } from './errors'

const LEGACY_CONVERSATIONS_MAX = 20
const LEGACY_MESSAGES_MAX = 60
const LEGACY_TITLE_MAX = 60
const LEGACY_BLOCK_CHARS_MAX = 400
const LEGACY_SKILLS_MAX = 12
const LEGACY_AI_SKILLS_IMPORT_MAX = 64
const LEGACY_AI_SKILL_LABEL_MAX = 60
const LEGACY_AI_SKILL_HANDLE_MAX = 60
const LEGACY_AI_SKILL_PROMPT_MAX = 8000

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new DomainError('INVALID_AI_INPUT', { field })
  return value as Record<string, unknown>
}

function readId(value: unknown, field: string, maxLength = AI_SESSION_ID_MAX_LENGTH): string {
  if (typeof value !== 'string' || value === '' || value.length > maxLength)
    throw new DomainError('INVALID_AI_INPUT', { field })
  return value
}

function readOptionalId(value: unknown, field: string, maxLength = AI_SESSION_ID_MAX_LENGTH): string | undefined {
  if (value === undefined || value === null || value === '')
    return undefined
  return readId(value, field, maxLength)
}

function readText(value: unknown, field: string, maxLength: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > maxLength)
    throw new DomainError('INVALID_AI_INPUT', { field })
  if (!allowEmpty && value.trim() === '')
    throw new DomainError('INVALID_AI_INPUT', { field })
  return value
}

export function parseConversationTitle(value: unknown): string {
  if (value === undefined || value === null)
    return ''
  if (typeof value !== 'string' || value.length > AI_CONVERSATION_TITLE_MAX_LENGTH * 4)
    throw new DomainError('INVALID_AI_INPUT', { field: 'title' })
  return value.trim().slice(0, AI_CONVERSATION_TITLE_MAX_LENGTH)
}

function readSkillRef(item: unknown): AiChatSkillRef {
  const record = asRecord(item, 'skillRefs')
  const id = readId(record.id, 'skillRefs.id', 100)
  const args = record.args === undefined || record.args === null
    ? undefined
    : readText(record.args, 'skillRefs.args', AI_CHAT_SKILL_ARGS_MAX_LENGTH, true).trim()
  return {
    id,
    ...(args
      ? { args }
      : {}),
  }
}

function readSkills(value: unknown): AiChatSkillRef[] {
  if (value === undefined || value === null)
    return []
  if (!Array.isArray(value))
    throw new DomainError('INVALID_AI_INPUT', { field: 'skillRefs' })
  if (value.length > AI_CHAT_SKILLS_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'skillRefs', max: AI_CHAT_SKILLS_MAX })
  return value.map(readSkillRef)
}

export function parseAiLegacySkillImportInput(payload: unknown): SkillsImportAiLegacyInput {
  const record = asRecord(payload, 'body')
  if (!Array.isArray(record.skills))
    throw new DomainError('INVALID_AI_INPUT', { field: 'skills' })
  if (record.skills.length > LEGACY_AI_SKILLS_IMPORT_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'skills', max: LEGACY_AI_SKILLS_IMPORT_MAX })
  const skills: AiLegacySkillInput[] = []
  for (const item of record.skills) {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      continue
    const entry = item as Record<string, unknown>
    if (typeof entry.id !== 'string' || entry.id === '' || entry.id.length > 100)
      continue
    if (typeof entry.label !== 'string' || typeof entry.prompt !== 'string')
      continue
    const label = entry.label.trim().slice(0, LEGACY_AI_SKILL_LABEL_MAX)
    const prompt = entry.prompt.trim().slice(0, LEGACY_AI_SKILL_PROMPT_MAX)
    if (!label || !prompt)
      continue
    skills.push({
      id: entry.id,
      label,
      handle: typeof entry.handle === 'string'
        ? entry.handle.trim().slice(0, LEGACY_AI_SKILL_HANDLE_MAX)
        : '',
      prompt,
      pinned: entry.pinned === true,
    })
  }
  return { skills }
}

function readSelection(value: unknown): string[] {
  if (value === undefined || value === null)
    return []
  if (!Array.isArray(value))
    throw new DomainError('INVALID_AI_INPUT', { field: 'selectionBlockIds' })
  if (value.length > AI_CHAT_SELECTION_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'selectionBlockIds', max: AI_CHAT_SELECTION_MAX })
  return value.map((item) => {
    if (typeof item !== 'string' || item === '' || item.length > AI_BLOCK_ID_MAX_LENGTH)
      throw new DomainError('INVALID_AI_INPUT', { field: 'selectionBlockIds' })
    return item
  })
}

function readRefs(value: unknown): ScriptAiRef[] {
  if (value === undefined || value === null)
    return []
  if (!Array.isArray(value))
    throw new DomainError('INVALID_AI_INPUT', { field: 'refs' })
  if (value.length > AI_CHAT_REFS_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'refs', max: AI_CHAT_REFS_MAX })
  return value.map((item) => {
    const record = asRecord(item, 'refs')
    if (!isScriptAiRefKind(record.kind))
      throw new DomainError('INVALID_AI_INPUT', { field: 'refs.kind' })
    return {
      kind: record.kind,
      id: readId(record.id, 'refs.id', 100),
    }
  })
}

export function parseAiChatSendInput(payload: unknown): AiChatSendInput {
  const record = asRecord(payload, 'body')
  const skillRefs = readSkills(record.skillRefs)
  const refs = readRefs(record.refs)
  const text = readText(record.text, 'text', AI_CHAT_MESSAGE_MAX_LENGTH, true)
  if (text.trim() === '' && skillRefs.length === 0 && refs.length === 0)
    throw new DomainError('INVALID_AI_INPUT', { field: 'text' })
  const conversationId = readOptionalId(record.conversationId, 'conversationId')
  return {
    ...(conversationId
      ? { conversationId }
      : {}),
    scriptId: readId(record.scriptId, 'scriptId'),
    sceneId: readId(record.sceneId, 'sceneId'),
    text: text.trim(),
    skillRefs,
    selectionBlockIds: readSelection(record.selectionBlockIds),
    refs,
  }
}

export function parseAiChatAttachInput(payload: unknown): AiChatAttachInput {
  const record = asRecord(payload, 'body')
  const runId = readOptionalId(record.runId, 'runId', AI_RUN_ID_MAX_LENGTH)
  const conversationId = readOptionalId(record.conversationId, 'conversationId')
  if (!runId && !conversationId)
    throw new DomainError('INVALID_AI_INPUT', { field: 'runId' })
  let lastSeq: number | undefined
  if (record.lastSeq !== undefined && record.lastSeq !== null) {
    if (typeof record.lastSeq !== 'number' || !Number.isInteger(record.lastSeq) || record.lastSeq < 0 || record.lastSeq > 1_000_000_000)
      throw new DomainError('INVALID_AI_INPUT', { field: 'lastSeq' })
    lastSeq = record.lastSeq
  }
  return {
    ...(runId
      ? { runId }
      : {}),
    ...(conversationId
      ? { conversationId }
      : {}),
    ...(lastSeq !== undefined
      ? { lastSeq }
      : {}),
  }
}

export function parseAiChatStopInput(payload: unknown): AiChatStopInput {
  const record = asRecord(payload, 'body')
  const runId = readOptionalId(record.runId, 'runId', AI_RUN_ID_MAX_LENGTH)
  const conversationId = readOptionalId(record.conversationId, 'conversationId')
  if (!runId && !conversationId)
    throw new DomainError('INVALID_AI_INPUT', { field: 'runId' })
  return {
    ...(runId
      ? { runId }
      : {}),
    ...(conversationId
      ? { conversationId }
      : {}),
  }
}

export function parseAiChatRetryInput(payload: unknown): AiChatRetryInput {
  const record = asRecord(payload, 'body')
  const mode = record.mode ?? undefined
  if (mode !== undefined && mode !== 'regenerate' && mode !== 'continue')
    throw new DomainError('INVALID_AI_INPUT', { field: 'mode' })
  return {
    conversationId: readId(record.conversationId, 'conversationId'),
    messageId: readId(record.messageId, 'messageId'),
    ...(mode === 'continue' || mode === 'regenerate'
      ? { mode }
      : {}),
  }
}

export function parseAiChatQueueInput(payload: unknown): AiChatQueueInput {
  const send = parseAiChatSendInput(payload)
  const conversationId = send.conversationId
  if (!conversationId)
    throw new DomainError('INVALID_AI_INPUT', { field: 'conversationId' })
  return {
    ...send,
    conversationId,
  }
}

export function parseAiChatCancelQueuedInput(payload: unknown): AiChatCancelQueuedInput {
  const record = asRecord(payload, 'body')
  return {
    conversationId: readId(record.conversationId, 'conversationId'),
    messageId: readId(record.messageId, 'messageId'),
  }
}

export function parseAiChatCompactInput(payload: unknown): AiChatCompactInput {
  const record = asRecord(payload, 'body')
  const conversationId = readId(record.conversationId, 'conversationId')
  if (record.instructions === undefined || record.instructions === null)
    return { conversationId }
  if (typeof record.instructions !== 'string' || record.instructions.length > AI_CHAT_SKILL_ARGS_MAX_LENGTH)
    throw new DomainError('INVALID_AI_INPUT', { field: 'instructions' })
  const instructions = record.instructions.trim()
  return {
    conversationId,
    ...(instructions !== ''
      ? { instructions }
      : {}),
  }
}

export function parseAiChatDrainQueueInput(payload: unknown): AiChatDrainQueueInput {
  const record = asRecord(payload, 'body')
  return {
    conversationId: readId(record.conversationId, 'conversationId'),
  }
}

function readLegacyBlocks(value: unknown): ScriptBlock[] {
  if (!Array.isArray(value))
    return []
  const blocks: ScriptBlock[] = []
  for (const item of value.slice(0, SCRIPT_SCENE_BLOCK_MAX_COUNT)) {
    const record = asRecord(item, 'proposal.blocks')
    if (!isScriptBlockType(record.type))
      continue
    if (typeof record.text !== 'string')
      continue
    const text = record.text.trim().slice(0, SCRIPT_BLOCK_TEXT_MAX_LENGTH)
    if (text === '')
      continue
    blocks.push({
      id: typeof record.id === 'string' && record.id !== ''
        ? record.id
        : `legacy-${blocks.length}`,
      type: record.type,
      text,
      ...(typeof record.characterId === 'string' && record.characterId !== ''
        ? { characterId: record.characterId }
        : {}),
      ...(record.type === 'shot' && isShotType(record.shot)
        ? { shot: record.shot }
        : {}),
    })
  }
  return blocks
}

const LEGACY_PROPOSAL_STATUSES: readonly ScriptAiProposalStatus[] = [
  'pending',
  'applied',
  'undone',
  'dismissed',
  'stale',
]
const LEGACY_MESSAGE_STATUSES: readonly ScriptAiMessageStatus[] = [
  'queued',
  'streaming',
  'interrupted',
  'done',
  'aborted',
  'error',
]

function readLegacyProposal(value: unknown): AiLegacyProposalInput | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id === '' || record.id.length > 100)
    return undefined
  const mode: ScriptAiProposalMode | null = record.mode === 'append' || record.mode === 'replace'
    ? record.mode
    : null
  if (!mode)
    return undefined
  const blocks = readLegacyBlocks(record.blocks)
  if (blocks.length === 0)
    return undefined
  const status = LEGACY_PROPOSAL_STATUSES.find(candidate => candidate === record.status) ?? 'pending'
  const targetBlockIds = Array.isArray(record.targetBlockIds)
    ? record.targetBlockIds.filter((item): item is string => typeof item === 'string' && item.length <= AI_BLOCK_ID_MAX_LENGTH).slice(0, AI_CHAT_SELECTION_MAX)
    : []
  const sceneId = typeof record.sceneId === 'string' && record.sceneId !== ''
    ? record.sceneId.slice(0, AI_SESSION_ID_MAX_LENGTH)
    : null
  const proposal: AiLegacyProposalInput = {
    id: record.id,
    mode,
    blocks,
    targetBlockIds,
    sceneId,
    status,
  }
  if (status === 'applied' && typeof record.applyId === 'string' && record.applyId !== '')
    proposal.applyId = record.applyId
  return proposal
}

function readLegacyMessage(value: unknown): AiLegacyMessageInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id === '' || record.id.length > 100)
    return null
  const role: ScriptAiRole | null = record.role === 'user' || record.role === 'assistant'
    ? record.role
    : null
  if (!role)
    return null
  const content = typeof record.content === 'string'
    ? record.content.slice(0, AI_CHAT_MESSAGE_MAX_LENGTH)
    : ''
  const status = LEGACY_MESSAGE_STATUSES.find(candidate => candidate === record.status) ?? 'done'
  let skills: ScriptAiSkillUse[] | undefined
  if (Array.isArray(record.skills) && record.skills.length > 0) {
    skills = record.skills
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
      .slice(0, LEGACY_SKILLS_MAX)
      .filter(item => typeof item.id === 'string' && item.id !== '')
      .map(item => ({
        id: String(item.id),
        handle: typeof item.handle === 'string'
          ? item.handle.slice(0, 60)
          : '',
        label: typeof item.label === 'string'
          ? item.label.slice(0, 60)
          : '',
        expanded: typeof item.prompt === 'string'
          ? item.prompt.slice(0, LEGACY_BLOCK_CHARS_MAX)
          : '',
      }))
    if (skills.length === 0)
      skills = undefined
  }
  const proposal = readLegacyProposal(record.proposal)
  const message: AiLegacyMessageInput = {
    id: record.id,
    role,
    content,
    createdAt: typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
      ? record.createdAt
      : Date.now(),
    status,
  }
  if (typeof record.replyTo === 'string' && record.replyTo !== '')
    message.replyTo = record.replyTo.slice(0, 100)
  if (skills)
    message.skills = skills
  if (proposal)
    message.proposal = proposal
  return message
}

function readLegacyConversation(value: unknown): AiLegacyConversationInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id === '' || record.id.length > 100)
    return null
  const title = typeof record.title === 'string'
    ? record.title.slice(0, LEGACY_TITLE_MAX)
    : ''
  const sceneId = typeof record.sceneId === 'string' && record.sceneId !== ''
    ? record.sceneId.slice(0, AI_SESSION_ID_MAX_LENGTH)
    : null
  const messages = Array.isArray(record.messages)
    ? record.messages.slice(0, LEGACY_MESSAGES_MAX).map(readLegacyMessage).filter((item): item is AiLegacyMessageInput => item !== null)
    : []
  const createdAt = typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
    ? record.createdAt
    : Date.now()
  const updatedAt = typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
    ? record.updatedAt
    : createdAt
  return {
    id: record.id,
    title,
    sceneId,
    createdAt,
    updatedAt,
    messages,
  }
}

export function parseLegacyImportInput(payload: unknown): AiSessionsImportLegacyInput {
  const record = asRecord(payload, 'body')
  const scriptId = readId(record.scriptId, 'scriptId')
  if (!Array.isArray(record.conversations))
    throw new DomainError('INVALID_AI_INPUT', { field: 'conversations' })
  if (record.conversations.length > LEGACY_CONVERSATIONS_MAX)
    throw new DomainError('AI_INPUT_TOO_LONG', { field: 'conversations', max: LEGACY_CONVERSATIONS_MAX })
  const conversations = record.conversations
    .map(readLegacyConversation)
    .filter((item): item is AiLegacyConversationInput => item !== null)
  return { scriptId, conversations }
}
