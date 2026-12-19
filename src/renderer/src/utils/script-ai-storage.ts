/**
 * Legacy localStorage chat history and AI skill list (read-only backups) plus small UI preferences.
 *
 * History now lives in the main-process SQLite store; the old `lamp:script-chat:v1:*` payload and
 * `lamp:ai-skills:v1` list are only parsed once so they can be imported, then left untouched.
 * Active conversation selection stays in localStorage because it is pure UI state.
 */

import type { AiLegacySkillInput, ScriptAiMessageStatus, ScriptAiProposalMode, ScriptAiProposalStatus, ScriptAiRole, ScriptBlock } from '@shared/types'
import { isScriptBlockType, isShotType, SCRIPT_SCENE_BLOCK_MAX_COUNT } from '@shared/types'

const LEGACY_KEY_PREFIX = 'lamp:script-chat:v1:'
const LEGACY_MIGRATED_PREFIX = 'lamp:script-chat:v1-migrated:'
const LEGACY_AI_SKILLS_KEY = 'lamp:ai-skills:v1'
const LEGACY_AI_SKILLS_MIGRATED_KEY = 'lamp:ai-skills:v1-migrated'
const ACTIVE_CONVERSATION_PREFIX = 'lamp:script-ai-active:v1:'
const STORE_VERSION = 1
const MAX_LEGACY_AI_SKILLS = 64

const MAX_CONVERSATIONS = 20
const MAX_MESSAGES_PER_CONVERSATION = 60
const MAX_MESSAGE_CHARS = 8000
const MAX_TITLE_CHARS = 60
const MAX_PROPOSAL_BLOCKS = SCRIPT_SCENE_BLOCK_MAX_COUNT
const MAX_BLOCK_CHARS = 2000

export interface LegacyAiSkillSnapshot {
  id: string
  label: string
  handle: string
  expanded: string
}

export interface LegacyAiProposal {
  id: string
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
  targetBlockIds: string[]
  sceneId: string | null
  status: ScriptAiProposalStatus
  applyId?: string
}

export interface LegacyAiMessage {
  id: string
  role: ScriptAiRole
  content: string
  createdAt: number
  status: ScriptAiMessageStatus
  replyTo?: string
  skills?: LegacyAiSkillSnapshot[]
  proposal?: LegacyAiProposal
  errorKey?: string
}

export interface LegacyAiConversation {
  id: string
  title: string
  sceneId: string | null
  createdAt: number
  updatedAt: number
  messages: LegacyAiMessage[]
}

export interface LegacyAiStore {
  version: 1
  activeId: string | null
  conversations: LegacyAiConversation[]
}

const MESSAGE_STATUSES = ['done', 'error', 'aborted'] as const
const PROPOSAL_STATUSES: readonly ScriptAiProposalStatus[] = [
  'pending',
  'applied',
  'undone',
  'dismissed',
  'stale',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string'
    ? value.slice(0, maxLength)
    : ''
}

function readTimestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback
}

function readStringArray(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value))
    return []
  return value.filter((item): item is string => typeof item === 'string' && item !== '').slice(0, maxItems)
}

function readBlocks(value: unknown): ScriptBlock[] {
  if (!Array.isArray(value))
    return []
  const blocks: ScriptBlock[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || item.id === '')
      continue
    if (!isScriptBlockType(item.type))
      continue
    const block: ScriptBlock = {
      id: item.id,
      type: item.type,
      text: readString(item.text, MAX_BLOCK_CHARS),
    }
    if (typeof item.characterId === 'string' && item.characterId !== '')
      block.characterId = item.characterId
    if (item.type === 'shot' && isShotType(item.shot))
      block.shot = item.shot
    blocks.push(block)
    if (blocks.length >= MAX_PROPOSAL_BLOCKS)
      break
  }
  return blocks
}

function readProposal(value: unknown, now: number): LegacyAiProposal | undefined {
  if (!isRecord(value))
    return undefined
  const status = PROPOSAL_STATUSES.find(candidate => candidate === value.status)
  if (!status)
    return undefined
  const blocks = readBlocks(value.blocks)
  if (blocks.length === 0)
    return undefined

  const proposal: LegacyAiProposal = {
    id: typeof value.id === 'string' && value.id !== ''
      ? value.id
      : `${now}`,
    mode: value.mode === 'replace'
      ? 'replace'
      : 'append',
    blocks,
    targetBlockIds: readStringArray(value.targetBlockIds, MAX_PROPOSAL_BLOCKS),
    sceneId: typeof value.sceneId === 'string' && value.sceneId !== ''
      ? value.sceneId
      : null,
    status,
  }
  if (status === 'applied' && typeof value.applyId === 'string' && value.applyId !== '')
    proposal.applyId = value.applyId
  return proposal
}

function readSkills(value: unknown): LegacyAiSkillSnapshot[] | undefined {
  if (!Array.isArray(value))
    return undefined
  const skills = value
    .filter(isRecord)
    .filter(skill => typeof skill.id === 'string' && skill.id !== '')
    .map(skill => ({
      id: String(skill.id),
      label: readString(skill.label, 60),
      handle: readString(skill.handle, 60),
      expanded: readString(skill.prompt, 400),
    }))
  return skills.length > 0
    ? skills
    : undefined
}

function readMessage(value: unknown, now: number): LegacyAiMessage | null {
  if (!isRecord(value))
    return null
  if (value.role !== 'user' && value.role !== 'assistant')
    return null
  const id = typeof value.id === 'string'
    ? value.id
    : ''
  if (id === '')
    return null

  const status = value.status === 'streaming'
    ? 'streaming'
    : (MESSAGE_STATUSES.find(candidate => candidate === value.status) ?? 'done')
  const content = readString(value.content, MAX_MESSAGE_CHARS)

  const message: LegacyAiMessage = {
    id,
    role: value.role,
    content,
    createdAt: readTimestamp(value.createdAt, now),
    status,
  }

  if (typeof value.replyTo === 'string' && value.replyTo !== '')
    message.replyTo = value.replyTo
  const skills = readSkills(value.skills)
  if (skills)
    message.skills = skills
  const proposal = readProposal(value.proposal, now)
  if (proposal)
    message.proposal = proposal
  if (typeof value.errorKey === 'string' && value.errorKey !== '')
    message.errorKey = value.errorKey

  if (message.role === 'assistant' && message.content.trim() === '' && !message.proposal)
    return null
  return message
}

function readMessages(value: unknown, now: number): LegacyAiMessage[] {
  if (!Array.isArray(value))
    return []
  const seen = new Set<string>()
  const messages: LegacyAiMessage[] = []
  for (const item of value) {
    const message = readMessage(item, now)
    if (!message || seen.has(message.id))
      continue
    seen.add(message.id)
    messages.push(message)
  }
  return messages.slice(-MAX_MESSAGES_PER_CONVERSATION)
}

function readConversation(value: unknown, now: number): LegacyAiConversation | null {
  if (!isRecord(value))
    return null
  const id = typeof value.id === 'string'
    ? value.id
    : ''
  if (id === '')
    return null

  const messages = readMessages(value.messages, now)
  const createdAt = readTimestamp(value.createdAt, now)
  return {
    id,
    title: readString(value.title, MAX_TITLE_CHARS),
    sceneId: typeof value.sceneId === 'string' && value.sceneId !== ''
      ? value.sceneId
      : null,
    createdAt,
    updatedAt: readTimestamp(value.updatedAt, createdAt),
    messages,
  }
}

function parseLegacyStore(value: unknown, now: number): LegacyAiStore | null {
  if (!isRecord(value) || value.version !== STORE_VERSION || !Array.isArray(value.conversations))
    return null
  const conversations: LegacyAiConversation[] = []
  const seen = new Set<string>()
  for (const item of value.conversations) {
    const conversation = readConversation(item, now)
    if (!conversation || seen.has(conversation.id))
      continue
    seen.add(conversation.id)
    conversations.push(conversation)
  }
  if (conversations.length === 0)
    return null
  const capped = [...conversations]
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, MAX_CONVERSATIONS)
    .map(conversation => ({
      ...conversation,
      messages: conversation.messages.slice(-MAX_MESSAGES_PER_CONVERSATION),
    }))
  const activeId = typeof value.activeId === 'string' && capped.some(conversation => conversation.id === value.activeId)
    ? value.activeId
    : capped[0]?.id ?? null
  return { version: STORE_VERSION, activeId, conversations: capped }
}

export function readLegacyScriptAiStore(scriptId: string): LegacyAiStore | null {
  try {
    const raw = localStorage.getItem(`${LEGACY_KEY_PREFIX}${scriptId}`)
    if (!raw)
      return null
    return parseLegacyStore(JSON.parse(raw) as unknown, Date.now())
  }
  catch {
    return null
  }
}

export function isLegacyChatMigrated(scriptId: string): boolean {
  try {
    return localStorage.getItem(`${LEGACY_MIGRATED_PREFIX}${scriptId}`) === '1'
  }
  catch {
    return false
  }
}

export function markLegacyChatMigrated(scriptId: string): void {
  try {
    localStorage.setItem(`${LEGACY_MIGRATED_PREFIX}${scriptId}`, '1')
  }
  catch {

  }
}

export function readActiveConversationId(scriptId: string): string | null {
  try {
    const value = localStorage.getItem(`${ACTIVE_CONVERSATION_PREFIX}${scriptId}`)
    return value && value !== ''
      ? value
      : null
  }
  catch {
    return null
  }
}

export function writeActiveConversationId(scriptId: string, conversationId: string | null): void {
  try {
    if (conversationId)
      localStorage.setItem(`${ACTIVE_CONVERSATION_PREFIX}${scriptId}`, conversationId)
    else
      localStorage.removeItem(`${ACTIVE_CONVERSATION_PREFIX}${scriptId}`)
  }
  catch {

  }
}

export function readLegacyAiSkills(): AiLegacySkillInput[] {
  try {
    const raw = localStorage.getItem(LEGACY_AI_SKILLS_KEY)
    if (!raw)
      return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed))
      return []
    const skills: AiLegacySkillInput[] = []
    for (const item of parsed.slice(0, MAX_LEGACY_AI_SKILLS)) {
      if (!item || typeof item !== 'object' || Array.isArray(item))
        continue
      const record = item as Record<string, unknown>
      if (typeof record.id !== 'string' || typeof record.label !== 'string' || typeof record.prompt !== 'string')
        continue
      skills.push({
        id: record.id.slice(0, 100),
        label: record.label.slice(0, 60),
        handle: typeof record.handle === 'string'
          ? record.handle.slice(0, 60)
          : '',
        prompt: record.prompt.slice(0, 8000),
        pinned: record.pinned === true,
      })
    }
    return skills
  }
  catch {
    return []
  }
}

export function isLegacyAiSkillsMigrated(): boolean {
  try {
    return localStorage.getItem(LEGACY_AI_SKILLS_MIGRATED_KEY) === '1'
  }
  catch {
    return false
  }
}

export function markLegacyAiSkillsMigrated(): void {
  try {
    localStorage.setItem(LEGACY_AI_SKILLS_MIGRATED_KEY, '1')
  }
  catch {

  }
}
