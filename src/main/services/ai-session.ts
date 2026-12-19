/**
 * Incremental SQLite persistence for AI chat sessions, messages, runs and compaction checkpoints.
 *
 * Shares the LocalStore connection but bypasses `store.update`: streaming writes are throttled
 * single-row UPDATEs, so a running reply never rewrites the whole script graph. Applying a delete
 * of a script still reaches conversations through the script_id foreign key.
 */

import type {
  AiLegacyConversationInput,
  ScriptAiCalledSkill,
  ScriptAiCompactionDto,
  ScriptAiContextDto,
  ScriptAiContextTokensDto,
  ScriptAiConversationDto,
  ScriptAiEditStatus,
  ScriptAiMessageDto,
  ScriptAiMessageStatus,
  ScriptAiProposalDto,
  ScriptAiProposalMode,
  ScriptAiProposalStatus,
  ScriptAiRef,
  ScriptAiRunStatus,
  ScriptAiSkillUse,
  ScriptAiUsageDto,
  ScriptBlock,
  ScriptSceneHeadingParts,
} from '@shared/types'
import type { DatabaseSync } from 'node:sqlite'
import { isScriptAiRefKind, isShotType } from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'

interface ConversationRow {
  id: string
  script_id: string
  title: string
  created_at: string
  updated_at: string
}

interface MessageRow {
  id: string
  conversation_id: string
  role: 'user' | 'assistant'
  content: string
  status: ScriptAiMessageStatus
  reply_to_id: string | null
  error_name: string | null
  context_json: string
  skills_json: string
  usage_json: string | null
  created_at: string
  updated_at: string
}

interface RunRow {
  id: string
  conversation_id: string
  assistant_message_id: string
  status: ScriptAiRunStatus
  seq: number
}

interface EditProposalRow {
  id: string
  scene_id: string
  status: ScriptAiEditStatus
  mode: ScriptAiProposalMode
  target_block_ids_json: string
  blocks_json: string
}

interface CompactionRow {
  id: string
  conversation_id: string
  through_message_id: string
  summary: string
  instructions: string
  tokens_before: number
  tokens_after: number
  created_at: string
}

export interface InsertCompactionInput {
  id: string
  conversationId: string
  throughMessageId: string
  summary: string
  instructions: string
  tokensBefore: number
  tokensAfter: number
  createdAt: string
}

export interface InsertMessageInput {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  status: ScriptAiMessageStatus
  replyToId?: string | null
  errorName?: string | null
  context?: ScriptAiContextDto
  skills?: ScriptAiSkillUse[]
  usage?: ScriptAiUsageDto | null
  createdAt?: string
  updatedAt?: string
}

function parseJson(raw: string | null): unknown {
  if (!raw)
    return null
  try {
    return JSON.parse(raw) as unknown
  }
  catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseRefs(value: unknown): ScriptAiRef[] | undefined {
  if (!Array.isArray(value))
    return undefined
  const refs: ScriptAiRef[] = []
  for (const item of value) {
    if (!isRecord(item) || !isScriptAiRefKind(item.kind) || typeof item.id !== 'string')
      continue
    refs.push({
      kind: item.kind,
      id: item.id,
      ...(typeof item.label === 'string' && item.label !== ''
        ? { label: item.label }
        : {}),
    })
  }
  return refs.length > 0
    ? refs
    : undefined
}

function parseTokens(value: unknown): ScriptAiContextTokensDto | undefined {
  if (!isRecord(value))
    return undefined
  const tokens: ScriptAiContextTokensDto = {
    system: 0,
    memory: 0,
    context: 0,
    history: 0,
    skills: 0,
    total: 0,
    window: 0,
  }
  let found = false
  for (const key of [
    'system',
    'memory',
    'context',
    'history',
    'skills',
    'total',
    'window',
  ] as const) {
    if (typeof value[key] === 'number' && Number.isFinite(value[key])) {
      tokens[key] = value[key]
      found = true
    }
  }
  return found
    ? tokens
    : undefined
}

function parseContext(raw: string): ScriptAiContextDto | undefined {
  const parsed = parseJson(raw)
  if (!isRecord(parsed))
    return undefined
  const context: ScriptAiContextDto = {}
  if (typeof parsed.sceneId === 'string' || parsed.sceneId === null)
    context.sceneId = parsed.sceneId
  if (typeof parsed.sceneTitle === 'string' && parsed.sceneTitle !== '')
    context.sceneTitle = parsed.sceneTitle
  if (Array.isArray(parsed.selectionBlockIds))
    context.selectionBlockIds = parsed.selectionBlockIds.filter((item): item is string => typeof item === 'string')
  if (typeof parsed.baseRevision === 'string')
    context.baseRevision = parsed.baseRevision
  const refs = parseRefs(parsed.refs)
  if (refs)
    context.refs = refs
  if (parsed.truncated === true)
    context.truncated = true
  if (typeof parsed.omittedBlocks === 'number' && Number.isFinite(parsed.omittedBlocks) && parsed.omittedBlocks > 0)
    context.omittedBlocks = parsed.omittedBlocks
  const tokens = parseTokens(parsed.tokens)
  if (tokens)
    context.tokens = tokens
  if (typeof parsed.continuedFrom === 'string' && parsed.continuedFrom !== '')
    context.continuedFrom = parsed.continuedFrom
  if (Array.isArray(parsed.calledSkills)) {
    const called: ScriptAiCalledSkill[] = []
    for (const item of parsed.calledSkills) {
      if (!isRecord(item) || typeof item.handle !== 'string')
        continue
      called.push({
        handle: item.handle,
        label: typeof item.label === 'string'
          ? item.label
          : item.handle,
      })
    }
    if (called.length > 0)
      context.calledSkills = called
  }
  return Object.keys(context).length > 0
    ? context
    : undefined
}

function parseSkills(raw: string): ScriptAiSkillUse[] | undefined {
  const parsed = parseJson(raw)
  if (!Array.isArray(parsed))
    return undefined
  const skills: ScriptAiSkillUse[] = []
  for (const item of parsed) {
    if (!isRecord(item) || typeof item.id !== 'string')
      continue
    const expanded = typeof item.expanded === 'string'
      ? item.expanded
      : (typeof item.prompt === 'string'
          ? item.prompt
          : '')
    skills.push({
      id: item.id,
      label: typeof item.label === 'string'
        ? item.label
        : '',
      handle: typeof item.handle === 'string'
        ? item.handle
        : '',
      expanded,
      ...(typeof item.args === 'string'
        ? { args: item.args }
        : {}),
    })
  }
  return skills.length > 0
    ? skills
    : undefined
}

function parseUsage(raw: string | null): ScriptAiUsageDto | undefined {
  const parsed = parseJson(raw)
  if (!isRecord(parsed))
    return undefined
  const usage: ScriptAiUsageDto = {}
  for (const key of [
    'inputTokens',
    'outputTokens',
    'promptTokens',
    'totalTokens',
    'cachedTokens',
    'cacheCreationTokens',
    'retryCount',
  ] as const) {
    if (typeof parsed[key] === 'number' && Number.isFinite(parsed[key]))
      usage[key] = parsed[key]
  }
  return Object.keys(usage).length > 0
    ? usage
    : undefined
}

function parseHeading(value: unknown): ScriptSceneHeadingParts | undefined {
  if (!isRecord(value))
    return undefined
  if (typeof value.number !== 'string' || typeof value.shot !== 'string'
    || typeof value.place !== 'string' || typeof value.time !== 'string') {
    return undefined
  }
  return {
    number: value.number,
    shot: value.shot,
    place: value.place,
    time: value.time,
  }
}

function parseBlocks(raw: string): ScriptBlock[] {
  const parsed = parseJson(raw)
  if (!Array.isArray(parsed))
    return []
  const blocks: ScriptBlock[] = []
  for (const item of parsed) {
    if (!isRecord(item))
      continue
    if (typeof item.id !== 'string' || typeof item.type !== 'string' || typeof item.text !== 'string')
      continue
    const block: ScriptBlock = {
      id: item.id,
      type: item.type as ScriptBlock['type'],
      text: item.text,
    }
    if (typeof item.characterId === 'string')
      block.characterId = item.characterId
    const heading = parseHeading(item.heading)
    if (heading)
      block.heading = heading
    if (typeof item.plain === 'boolean')
      block.plain = item.plain
    if (isShotType(item.shot))
      block.shot = item.shot
    blocks.push(block)
  }
  return blocks
}

function parseStringArray(raw: string): string[] {
  const parsed = parseJson(raw)
  return Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === 'string')
    : []
}

function proposalStatus(status: ScriptAiEditStatus): ScriptAiProposalStatus {
  if (status === 'discarded')
    return 'dismissed'
  if (status === 'reverted')
    return 'undone'
  return status
}

function toProposal(row: EditProposalRow): ScriptAiProposalDto {
  const proposal: ScriptAiProposalDto = {
    id: row.id,
    mode: row.mode,
    blocks: parseBlocks(row.blocks_json),
    targetBlockIds: parseStringArray(row.target_block_ids_json),
    sceneId: row.scene_id,
    status: proposalStatus(row.status),
  }
  if (row.status === 'applied')
    proposal.applyId = row.id
  return proposal
}

function isoFromMs(value: number, fallback: string): string {
  return Number.isFinite(value) && value > 0
    ? new Date(value).toISOString()
    : fallback
}

export class AiSessionStore {
  private readonly db: DatabaseSync
  private readonly updateContentStmt: ReturnType<DatabaseSync['prepare']>
  private readonly updateStatusStmt: ReturnType<DatabaseSync['prepare']>
  private readonly updateUsageStmt: ReturnType<DatabaseSync['prepare']>
  private readonly resetRetryStmt: ReturnType<DatabaseSync['prepare']>
  private readonly continueMessageStmt: ReturnType<DatabaseSync['prepare']>
  private readonly promoteQueuedStmt: ReturnType<DatabaseSync['prepare']>
  private readonly deleteQueuedStmt: ReturnType<DatabaseSync['prepare']>
  private readonly updateRunSeqStmt: ReturnType<DatabaseSync['prepare']>
  private readonly updateContextStmt: ReturnType<DatabaseSync['prepare']>

  constructor(db: DatabaseSync) {
    this.db = db
    this.updateContentStmt = db.prepare(`
      UPDATE script_ai_messages SET content = ?, updated_at = ? WHERE id = ?
    `)
    this.updateStatusStmt = db.prepare(`
      UPDATE script_ai_messages SET status = ?, error_name = ?, updated_at = ? WHERE id = ?
    `)
    this.updateUsageStmt = db.prepare(`
      UPDATE script_ai_messages SET usage_json = ?, updated_at = ? WHERE id = ?
    `)
    this.resetRetryStmt = db.prepare(`
      UPDATE script_ai_messages
      SET content = ?, status = 'streaming', error_name = NULL, usage_json = NULL, updated_at = ?
      WHERE id = ?
    `)
    this.continueMessageStmt = db.prepare(`
      UPDATE script_ai_messages
      SET status = 'streaming', error_name = NULL, usage_json = NULL, context_json = ?, updated_at = ?
      WHERE id = ?
    `)
    this.promoteQueuedStmt = db.prepare(`
      UPDATE script_ai_messages
      SET status = 'done', error_name = NULL, created_at = ?, updated_at = ?
      WHERE id = ? AND status = 'queued'
    `)
    this.deleteQueuedStmt = db.prepare(`
      DELETE FROM script_ai_messages
      WHERE id = ? AND conversation_id = ? AND role = 'user' AND status = 'queued'
    `)
    this.updateRunSeqStmt = db.prepare('UPDATE script_ai_runs SET seq = ? WHERE id = ?')
    this.updateContextStmt = db.prepare('UPDATE script_ai_messages SET context_json = ? WHERE id = ?')
  }

  private conversationRow(id: string): ConversationRow | undefined {
    return this.db.prepare(`
      SELECT id, script_id, title, created_at, updated_at
      FROM script_ai_conversations
      WHERE id = ?
    `).get(id) as ConversationRow | undefined
  }

  private messageRows(conversationId: string): MessageRow[] {
    return this.db.prepare(`
      SELECT id, conversation_id, role, content, status, reply_to_id, error_name, context_json,
        skills_json, usage_json, created_at, updated_at
      FROM script_ai_messages
      WHERE conversation_id = ?
      ORDER BY CASE WHEN status = 'queued' THEN 1 ELSE 0 END ASC, created_at ASC, id ASC
    `).all(conversationId) as unknown as MessageRow[]
  }

  private messageRow(id: string): MessageRow | undefined {
    return this.db.prepare(`
      SELECT id, conversation_id, role, content, status, reply_to_id, error_name, context_json,
        skills_json, usage_json, created_at, updated_at
      FROM script_ai_messages
      WHERE id = ?
    `).get(id) as unknown as MessageRow | undefined
  }

  private proposalForMessage(messageId: string): ScriptAiProposalDto | undefined {
    const row = this.db.prepare(`
      SELECT id, scene_id, status, mode, target_block_ids_json, blocks_json
      FROM script_ai_edits
      WHERE message_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `).get(messageId) as unknown as EditProposalRow | undefined
    return row
      ? toProposal(row)
      : undefined
  }

  private toMessageDto(row: MessageRow): ScriptAiMessageDto {
    const message: ScriptAiMessageDto = {
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }
    if (row.reply_to_id)
      message.replyToId = row.reply_to_id
    if (row.error_name)
      message.errorName = row.error_name
    const skills = parseSkills(row.skills_json)
    if (skills)
      message.skills = skills
    const context = parseContext(row.context_json)
    if (context)
      message.context = context
    const usage = parseUsage(row.usage_json)
    if (usage)
      message.usage = usage
    const proposal = this.proposalForMessage(row.id)
    if (proposal)
      message.proposal = proposal
    return message
  }

  private activeRunId(conversationId: string): string | null {
    const row = this.db.prepare(`
      SELECT id FROM script_ai_runs
      WHERE conversation_id = ? AND status = 'running'
      ORDER BY started_at DESC, id DESC
      LIMIT 1
    `).get(conversationId) as { id?: string } | undefined
    return typeof row?.id === 'string'
      ? row.id
      : null
  }

  private toConversationDto(row: ConversationRow): ScriptAiConversationDto {
    return {
      id: row.id,
      scriptId: row.script_id,
      title: row.title,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      messages: this.messageRows(row.id).map(message => this.toMessageDto(message)),
      compactions: this.listCompactions(row.id),
      activeRunId: this.activeRunId(row.id),
    }
  }

  private toCompactionDto(row: CompactionRow): ScriptAiCompactionDto {
    return {
      id: row.id,
      conversationId: row.conversation_id,
      throughMessageId: row.through_message_id,
      summary: row.summary,
      instructions: row.instructions,
      tokensBefore: row.tokens_before,
      tokensAfter: row.tokens_after,
      createdAt: row.created_at,
    }
  }

  listCompactions(conversationId: string): ScriptAiCompactionDto[] {
    const rows = this.db.prepare(`
      SELECT id, conversation_id, through_message_id, summary, instructions,
        tokens_before, tokens_after, created_at
      FROM script_ai_compactions
      WHERE conversation_id = ?
      ORDER BY created_at ASC, id ASC
    `).all(conversationId) as unknown as CompactionRow[]
    return rows.map(row => this.toCompactionDto(row))
  }

  insertCompaction(input: InsertCompactionInput): ScriptAiCompactionDto {
    this.db.prepare(`
      INSERT INTO script_ai_compactions (
        id, conversation_id, through_message_id, summary, instructions,
        tokens_before, tokens_after, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.id,
      input.conversationId,
      input.throughMessageId,
      input.summary,
      input.instructions,
      input.tokensBefore,
      input.tokensAfter,
      input.createdAt,
    )
    return {
      id: input.id,
      conversationId: input.conversationId,
      throughMessageId: input.throughMessageId,
      summary: input.summary,
      instructions: input.instructions,
      tokensBefore: input.tokensBefore,
      tokensAfter: input.tokensAfter,
      createdAt: input.createdAt,
    }
  }

  listConversations(scriptId: string): ScriptAiConversationDto[] {
    const rows = this.db.prepare(`
      SELECT id, script_id, title, created_at, updated_at
      FROM script_ai_conversations
      WHERE script_id = ?
      ORDER BY updated_at DESC, id DESC
    `).all(scriptId) as unknown as ConversationRow[]
    return rows.map(row => this.toConversationDto(row))
  }

  getConversation(id: string): ScriptAiConversationDto | null {
    const row = this.conversationRow(id)
    return row
      ? this.toConversationDto(row)
      : null
  }

  requireConversation(id: string): ScriptAiConversationDto {
    const conversation = this.getConversation(id)
    if (!conversation)
      throw new DomainError('AI_SESSION_NOT_FOUND')
    return conversation
  }

  createConversation(scriptId: string, title = ''): ScriptAiConversationDto {
    const now = nowIso()
    const id = uuid7()
    this.db.prepare(`
      INSERT INTO script_ai_conversations (id, script_id, title, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, scriptId, title, now, now)
    return this.requireConversation(id)
  }

  renameConversation(id: string, title: string): ScriptAiConversationDto {
    const now = nowIso()
    const result = this.db.prepare(`
      UPDATE script_ai_conversations SET title = ?, updated_at = ? WHERE id = ?
    `).run(title, now, id)
    if (Number(result.changes) === 0)
      throw new DomainError('AI_SESSION_NOT_FOUND')
    return this.requireConversation(id)
  }

  deleteConversation(id: string): void {
    this.db.prepare('DELETE FROM script_ai_conversations WHERE id = ?').run(id)
  }

  touchConversation(id: string, now = nowIso()): void {
    this.db.prepare('UPDATE script_ai_conversations SET updated_at = ? WHERE id = ?').run(now, id)
  }

  insertMessage(input: InsertMessageInput): ScriptAiMessageDto {
    const now = input.createdAt ?? nowIso()
    const updatedAt = input.updatedAt ?? now
    this.db.prepare(`
      INSERT INTO script_ai_messages (
        id, conversation_id, role, content, status, reply_to_id, error_name,
        context_json, skills_json, usage_json, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.id,
      input.conversationId,
      input.role,
      input.content,
      input.status,
      input.replyToId ?? null,
      input.errorName ?? null,
      JSON.stringify(input.context ?? {}),
      JSON.stringify(input.skills ?? []),
      input.usage
        ? JSON.stringify(input.usage)
        : null,
      now,
      updatedAt,
    )
    return this.requireMessage(input.id)
  }

  requireMessage(id: string): ScriptAiMessageDto {
    const row = this.messageRow(id)
    if (!row)
      throw new DomainError('AI_SESSION_NOT_FOUND')
    return this.toMessageDto(row)
  }

  findMessage(id: string): ScriptAiMessageDto | null {
    const row = this.messageRow(id)
    return row
      ? this.toMessageDto(row)
      : null
  }

  listMessages(conversationId: string): ScriptAiMessageDto[] {
    return this.messageRows(conversationId).map(row => this.toMessageDto(row))
  }

  updateMessageContent(id: string, content: string, now = nowIso()): void {
    this.updateContentStmt.run(content, now, id)
  }

  updateMessageStatus(
    id: string,
    status: ScriptAiMessageStatus,
    errorName: string | null = null,
    now = nowIso(),
  ): void {
    this.updateStatusStmt.run(status, errorName, now, id)
  }

  resetMessageForRetry(id: string, content: string, now = nowIso()): void {
    this.resetRetryStmt.run(content, now, id)
  }

  updateMessageUsage(id: string, usage: ScriptAiUsageDto, now = nowIso()): void {
    const row = this.messageRow(id)
    const current = parseUsage(row?.usage_json ?? null) ?? {}
    this.updateUsageStmt.run(JSON.stringify({
      ...current,
      ...usage,
    }), now, id)
  }

  markMessageForContinue(id: string, context: ScriptAiContextDto, now = nowIso()): void {
    this.continueMessageStmt.run(JSON.stringify(context), now, id)
  }

  updateMessageContext(id: string, context: ScriptAiContextDto): void {
    this.updateContextStmt.run(JSON.stringify(context), id)
  }

  findNextQueued(conversationId: string): ScriptAiMessageDto | null {
    const row = this.db.prepare(`
      SELECT id, conversation_id, role, content, status, reply_to_id, error_name, context_json,
        skills_json, usage_json, created_at, updated_at
      FROM script_ai_messages
      WHERE conversation_id = ? AND role = 'user' AND status = 'queued'
      ORDER BY created_at ASC, id ASC
      LIMIT 1
    `).get(conversationId) as unknown as MessageRow | undefined
    return row
      ? this.toMessageDto(row)
      : null
  }

  promoteQueuedMessage(id: string, now = nowIso()): boolean {
    return Number(this.promoteQueuedStmt.run(now, now, id).changes) > 0
  }

  deleteQueuedMessage(conversationId: string, id: string): boolean {
    return Number(this.deleteQueuedStmt.run(id, conversationId).changes) > 0
  }

  insertRun(runId: string, conversationId: string, assistantMessageId: string, now = nowIso()): void {
    this.db.prepare(`
      INSERT INTO script_ai_runs (id, conversation_id, assistant_message_id, status, seq, started_at)
      VALUES (?, ?, ?, 'running', 0, ?)
    `).run(runId, conversationId, assistantMessageId, now)
  }

  updateRunSeq(runId: string, seq: number): void {
    this.updateRunSeqStmt.run(seq, runId)
  }

  finishRun(
    runId: string,
    status: Exclude<ScriptAiRunStatus, 'running'>,
    seq: number,
    errorName: string | null = null,
    now = nowIso(),
  ): void {
    this.db.prepare(`
      UPDATE script_ai_runs
      SET status = ?, seq = ?, error_name = ?, ended_at = ?
      WHERE id = ?
    `).run(status, seq, errorName, now, runId)
  }

  getRun(runId: string): {
    id: string
    conversationId: string
    assistantMessageId: string
    status: ScriptAiRunStatus
    seq: number
  } | null {
    const row = this.db.prepare(`
      SELECT id, conversation_id, assistant_message_id, status, seq
      FROM script_ai_runs
      WHERE id = ?
    `).get(runId) as unknown as RunRow | undefined
    if (!row)
      return null
    return {
      id: row.id,
      conversationId: row.conversation_id,
      assistantMessageId: row.assistant_message_id,
      status: row.status,
      seq: row.seq,
    }
  }

  getLatestRunForMessage(messageId: string): { id: string, seq: number } | null {
    const row = this.db.prepare(`
      SELECT id, seq
      FROM script_ai_runs
      WHERE assistant_message_id = ?
      ORDER BY started_at DESC, id DESC
      LIMIT 1
    `).get(messageId) as { id?: string, seq?: number } | undefined
    if (!row?.id)
      return null
    return {
      id: row.id,
      seq: typeof row.seq === 'number'
        ? row.seq
        : 0,
    }
  }

  recoverInterrupted(now = nowIso()): void {
    this.db.prepare(`
      UPDATE script_ai_messages SET status = 'interrupted', updated_at = ?
      WHERE status = 'streaming'
    `).run(now)
    this.db.prepare(`
      UPDATE script_ai_runs SET status = 'interrupted', ended_at = ?
      WHERE status = 'running'
    `).run(now)
  }

  importLegacy(scriptId: string, conversations: AiLegacyConversationInput[]): void {
    const now = nowIso()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const insertConversation = this.db.prepare(`
        INSERT OR IGNORE INTO script_ai_conversations (id, script_id, title, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      const insertMessage = this.db.prepare(`
        INSERT OR IGNORE INTO script_ai_messages (
          id, conversation_id, role, content, status, reply_to_id, error_name,
          context_json, skills_json, usage_json, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      for (const conversation of conversations) {
        const createdAt = isoFromMs(conversation.createdAt, now)
        const updatedAt = isoFromMs(conversation.updatedAt, createdAt)
        insertConversation.run(conversation.id, scriptId, conversation.title, createdAt, updatedAt)
        for (const message of conversation.messages) {
          const messageAt = isoFromMs(message.createdAt, updatedAt)
          const status: ScriptAiMessageStatus = message.status === 'streaming'
            ? 'interrupted'
            : message.status
          const context: ScriptAiContextDto = conversation.sceneId
            ? { sceneId: conversation.sceneId }
            : {}
          insertMessage.run(
            message.id,
            conversation.id,
            message.role,
            message.content,
            status,
            message.replyTo ?? null,
            message.status === 'error'
              ? 'AI_UPSTREAM_ERROR'
              : null,
            JSON.stringify(context),
            JSON.stringify(message.skills ?? []),
            null,
            messageAt,
            messageAt,
          )
        }
      }
      this.db.exec('COMMIT')
    }
    catch (cause) {
      try {
        this.db.exec('ROLLBACK')
      }
      catch (rollbackCause) {
        console.error('[ai-session] 回滚旧会话迁移失败：', rollbackCause)
      }
      throw cause
    }
  }
}
