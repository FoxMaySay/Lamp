/**
 * Main-process AI session engine: creates conversations/messages/runs, drives one active run per
 * conversation, throttles content persistence, broadcasts sequenced events and recovers on restart.
 *
 * A run outlives the page that started it. The renderer can re-attach at any time and receive a
 * snapshot plus later `seq`-ordered events; stopping or quitting finalizes state synchronously so
 * the database never keeps a dangling streaming row.
 */

import type {
  AiChatAttachInput,
  AiChatAttachResult,
  AiChatEvent,
  AiChatEventBase,
  AiChatRetryInput,
  AiChatRetryResult,
  AiChatSendInput,
  AiChatSendResult,
  AiChatSnapshot,
  AiChatStopInput,
  AiConfigDto,
  AiLegacyConversationInput,
  ApiErrorName,
  ScriptAiContextDto,
  ScriptAiConversationDto,
  ScriptAiMessageDto,
  ScriptAiMessageStatus,
  ScriptAiProposalDto,
  ScriptAiSkillSnapshot,
} from '@shared/types'
import type { BrowserWindow } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import type { LocalStore, ScriptSceneRecord } from '../data/store'
import type { AiChatTurnEvent } from './ai-chat'
import type { ScriptAiHistoryMessage } from './ai-prompt'
import { AI_CONVERSATION_TITLE_MAX_LENGTH } from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { normalizeStoredBlocks, scriptBlocksRevision } from '@shared/utils/script-blocks'
import { uuid7 } from '@shared/utils/uuid7'
import { runAiChatTurn } from './ai-chat'
import { getAiConfig, resolveAiConfig } from './ai-config'
import { clearAiEditMessageLinks, linkLegacyAiEditMessages } from './ai-edits'
import { AiSessionStore } from './ai-session'
import { DomainError, toApiErrorPayload } from './errors'
import { requireScene, requireScript } from './script-access'

const HISTORY_LIMIT = 20
const PERSIST_INTERVAL_MS = 400
const PERSIST_CHARS = 512
const TERMINAL_EVENT_COUNT = 2

interface ActiveRun {
  runId: string
  conversationId: string
  assistantMessageId: string
  scriptId: string
  sceneId: string
  selectionBlockIds: string[]
  skills: ScriptAiSkillSnapshot[]
  controller: AbortController
  seq: number
  content: string
  persistedLength: number
  flushTimer: ReturnType<typeof setTimeout> | null
  proposal?: ScriptAiProposalDto
  finalized: boolean
}

interface StartRunInput {
  conversationId: string
  scriptId: string
  sceneId: string
  selectionBlockIds: string[]
  skills: ScriptAiSkillSnapshot[]
  assistantMessageId: string
  config: AiConfigDto
  history: ScriptAiHistoryMessage[]
}

type RunnerEvent
  = | AiChatTurnEvent
    | { type: 'status', status: ScriptAiMessageStatus }
    | { type: 'done' }
    | { type: 'error', name: ApiErrorName, message: string }

function buildHistory(messages: ScriptAiMessageDto[], throughMessageId: string): ScriptAiHistoryMessage[] {
  const index = messages.findIndex(message => message.id === throughMessageId)
  const slice = index >= 0
    ? messages.slice(0, index + 1)
    : messages
  return slice
    .map((message): ScriptAiHistoryMessage => ({
      role: message.role,
      content: message.content.trim() || message.skills?.map(skill => skill.label).join(' / ') || '',
    }))
    .filter(message => message.content !== '')
    .slice(-HISTORY_LIMIT)
}

function snapshotFromMessage(message: ScriptAiMessageDto, seq: number): AiChatSnapshot {
  return {
    content: message.content,
    status: message.status,
    seq,
    ...(message.errorName
      ? { errorName: message.errorName }
      : {}),
    ...(message.proposal
      ? { proposal: message.proposal }
      : {}),
    ...(message.usage
      ? { usage: message.usage }
      : {}),
  }
}

export class AiRunner {
  private readonly store: LocalStore
  private readonly getWindow: () => BrowserWindow | null
  private sessions: AiSessionStore | null = null
  private readonly active = new Map<string, ActiveRun>()

  constructor(store: LocalStore, getWindow: () => BrowserWindow | null) {
    this.store = store
    this.getWindow = getWindow
  }

  async init(): Promise<void> {
    if (this.sessions)
      return
    const db: DatabaseSync = await this.store.database()
    const sessions = new AiSessionStore(db)
    sessions.recoverInterrupted()
    this.sessions = sessions
  }

  private requireSessions(): AiSessionStore {
    if (!this.sessions)
      throw new DomainError('INTERNAL_ERROR')
    return this.sessions
  }

  private activeRunForConversation(conversationId: string): ActiveRun | undefined {
    for (const run of this.active.values()) {
      if (run.conversationId === conversationId)
        return run
    }
    return undefined
  }

  private emit(run: ActiveRun, event: RunnerEvent): void {
    if (run.finalized)
      return
    run.seq += 1
    const base: AiChatEventBase = {
      runId: run.runId,
      conversationId: run.conversationId,
      messageId: run.assistantMessageId,
      seq: run.seq,
    }
    let payload: AiChatEvent
    switch (event.type) {
      case 'delta':
        payload = { ...base, type: 'delta', text: event.text }
        break
      case 'proposal':
        payload = { ...base, type: 'proposal', proposal: event.proposal }
        break
      case 'status':
        payload = { ...base, type: 'status', status: event.status }
        break
      case 'error':
        payload = {
          ...base,
          type: 'error',
          name: event.name,
          message: event.message,
        }
        break
      default:
        payload = { ...base, type: 'done' }
        break
    }
    const window = this.getWindow()
    if (window && !window.isDestroyed())
      window.webContents.send('ai-chat:event', payload)
  }

  private clearFlushTimer(run: ActiveRun): void {
    if (run.flushTimer) {
      clearTimeout(run.flushTimer)
      run.flushTimer = null
    }
  }

  private flushContent(run: ActiveRun): void {
    const sessions = this.requireSessions()
    this.clearFlushTimer(run)
    if (run.persistedLength === run.content.length)
      return
    sessions.updateMessageContent(run.assistantMessageId, run.content)
    sessions.updateRunSeq(run.runId, run.seq)
    run.persistedLength = run.content.length
  }

  private finalizeRun(
    run: ActiveRun,
    status: 'done' | 'aborted' | 'error' | 'interrupted',
    errorName: ApiErrorName | null,
    errorMessage: string | null,
    broadcast: boolean,
  ): void {
    if (run.finalized)
      return
    const sessions = this.requireSessions()
    this.clearFlushTimer(run)
    const now = nowIso()
    const finalSeq = run.seq + (broadcast
      ? TERMINAL_EVENT_COUNT
      : 0)
    sessions.updateMessageContent(run.assistantMessageId, run.content, now)
    sessions.updateMessageStatus(run.assistantMessageId, status, errorName, now)
    sessions.finishRun(run.runId, status, finalSeq, errorName, now)
    sessions.touchConversation(run.conversationId, now)
    run.persistedLength = run.content.length
    if (broadcast) {
      if (status === 'error' && errorName) {
        this.emit(run, {
          type: 'error',
          name: errorName,
          message: errorMessage ?? '',
        })
      }
      else {
        this.emit(run, { type: 'status', status })
      }
      this.emit(run, { type: 'done' })
    }
    run.finalized = true
    this.active.delete(run.runId)
    run.controller.abort()
  }

  private discardRun(run: ActiveRun): void {
    run.finalized = true
    this.clearFlushTimer(run)
    this.active.delete(run.runId)
    run.controller.abort()
  }

  private appendDelta(run: ActiveRun, text: string): void {
    run.content += text
    this.emit(run, { type: 'delta', text })
    if (run.content.length - run.persistedLength >= PERSIST_CHARS) {
      this.flushContent(run)
      return
    }
    if (!run.flushTimer) {
      run.flushTimer = setTimeout(() => {
        run.flushTimer = null
        if (!run.finalized)
          this.flushContent(run)
      }, PERSIST_INTERVAL_MS)
    }
  }

  private startRun(input: StartRunInput): string {
    const sessions = this.requireSessions()
    const runId = uuid7()
    sessions.insertRun(runId, input.conversationId, input.assistantMessageId, nowIso())
    const run: ActiveRun = {
      runId,
      conversationId: input.conversationId,
      assistantMessageId: input.assistantMessageId,
      scriptId: input.scriptId,
      sceneId: input.sceneId,
      selectionBlockIds: input.selectionBlockIds,
      skills: input.skills,
      controller: new AbortController(),
      seq: 0,
      content: '',
      persistedLength: 0,
      flushTimer: null,
      finalized: false,
    }
    this.active.set(runId, run)
    void this.execute(run, input.config, input.history)
    return runId
  }

  private async execute(run: ActiveRun, config: AiConfigDto, history: ScriptAiHistoryMessage[]): Promise<void> {
    try {
      await runAiChatTurn({
        store: this.store,
        scriptId: run.scriptId,
        sceneId: run.sceneId,
        selectionBlockIds: run.selectionBlockIds,
        skills: run.skills,
        history,
        messageId: run.assistantMessageId,
        config,
        signal: run.controller.signal,
        emit: (event) => {
          if (run.finalized)
            return
          if (event.type === 'delta') {
            this.appendDelta(run, event.text)
            return
          }
          run.proposal = event.proposal
          this.emit(run, event)
        },
      })
      if (run.finalized)
        return
      this.finalizeRun(run, run.controller.signal.aborted
        ? 'aborted'
        : 'done', null, null, true)
    }
    catch (cause) {
      if (run.finalized)
        return
      if (run.controller.signal.aborted) {
        this.finalizeRun(run, 'aborted', null, null, true)
        return
      }
      const failure = toApiErrorPayload(cause)
      this.finalizeRun(run, 'error', failure.name, failure.message, true)
    }
  }

  private async requireConfig(): Promise<AiConfigDto> {
    const stored = await getAiConfig(this.store)
    const config = resolveAiConfig(stored)
    if (!config)
      throw new DomainError('AI_NOT_CONFIGURED')
    return config
  }

  private buildTurnContext(input: AiChatSendInput, scene: ScriptSceneRecord): ScriptAiContextDto {
    const baseRevision = scriptBlocksRevision(normalizeStoredBlocks(scene.blocks))
    return {
      sceneId: input.sceneId,
      selectionBlockIds: [...input.selectionBlockIds],
      baseRevision,
      ...(input.refs && input.refs.length > 0
        ? {
            refs: [...input.refs],
          }
        : {}),
    }
  }

  private insertTurnMessages(
    input: AiChatSendInput,
    conversationId: string,
    context: ScriptAiContextDto,
    now: string,
  ): { userMessage: ScriptAiMessageDto, assistantMessage: ScriptAiMessageDto } {
    const sessions = this.requireSessions()
    const userMessage = sessions.insertMessage({
      id: uuid7(),
      conversationId,
      role: 'user',
      content: input.text,
      status: 'done',
      context,
      skills: input.skillRefs,
      createdAt: now,
      updatedAt: now,
    })
    const assistantMessage = sessions.insertMessage({
      id: uuid7(),
      conversationId,
      role: 'assistant',
      content: '',
      status: 'streaming',
      replyToId: userMessage.id,
      context,
      createdAt: now,
      updatedAt: now,
    })
    return { userMessage, assistantMessage }
  }

  listConversations(scriptId: string): ScriptAiConversationDto[] {
    return this.requireSessions().listConversations(scriptId)
  }

  getConversation(conversationId: string): ScriptAiConversationDto {
    return this.requireSessions().requireConversation(conversationId)
  }

  async createConversation(scriptId: string, title: string): Promise<ScriptAiConversationDto> {
    const state = await this.store.read()
    requireScript(state, scriptId)
    return this.requireSessions().createConversation(scriptId, title)
  }

  renameConversation(conversationId: string, title: string): ScriptAiConversationDto {
    return this.requireSessions().renameConversation(conversationId, title)
  }

  async deleteConversation(conversationId: string): Promise<void> {
    const sessions = this.requireSessions()
    const run = this.activeRunForConversation(conversationId)
    if (run)
      this.discardRun(run)
    const conversation = sessions.getConversation(conversationId)
    if (!conversation)
      return
    await clearAiEditMessageLinks(this.store, conversation.messages.map(message => message.id))
    sessions.deleteConversation(conversationId)
  }

  async importLegacy(scriptId: string, conversations: AiLegacyConversationInput[]): Promise<ScriptAiConversationDto[]> {
    const state = await this.store.read()
    requireScript(state, scriptId)
    const sessions = this.requireSessions()
    sessions.importLegacy(scriptId, conversations)
    const links: Array<{ editId: string, messageId: string }> = []
    for (const conversation of conversations) {
      for (const message of conversation.messages) {
        if (message.proposal)
          links.push({ editId: message.proposal.id, messageId: message.id })
      }
    }
    await linkLegacyAiEditMessages(this.store, scriptId, links)
    return sessions.listConversations(scriptId)
  }

  async send(input: AiChatSendInput): Promise<AiChatSendResult> {
    const sessions = this.requireSessions()
    const state = await this.store.read()
    const script = requireScript(state, input.scriptId)
    const scene = requireScene(script, input.sceneId)
    const config = await this.requireConfig()

    let conversation: ScriptAiConversationDto
    if (input.conversationId) {
      conversation = sessions.requireConversation(input.conversationId)
      if (conversation.scriptId !== input.scriptId)
        throw new DomainError('AI_SESSION_NOT_FOUND')
      if (this.activeRunForConversation(conversation.id))
        throw new DomainError('AI_CHAT_BUSY')
    }
    else {
      const title = (input.text.slice(0, 20) || input.skillRefs[0]?.label || '').slice(0, AI_CONVERSATION_TITLE_MAX_LENGTH)
      conversation = sessions.createConversation(input.scriptId, title)
    }

    const now = nowIso()
    const context = this.buildTurnContext(input, scene)
    const { userMessage, assistantMessage } = this.insertTurnMessages(input, conversation.id, context, now)
    sessions.touchConversation(conversation.id, now)
    const history = buildHistory(sessions.listMessages(conversation.id), userMessage.id)
    const runId = this.startRun({
      conversationId: conversation.id,
      scriptId: input.scriptId,
      sceneId: input.sceneId,
      selectionBlockIds: input.selectionBlockIds,
      skills: input.skillRefs,
      assistantMessageId: assistantMessage.id,
      config,
      history,
    })
    return {
      conversationId: conversation.id,
      userMessageId: userMessage.id,
      assistantMessageId: assistantMessage.id,
      runId,
    }
  }

  private activeSnapshot(run: ActiveRun): AiChatAttachResult {
    return {
      runId: run.runId,
      conversationId: run.conversationId,
      messageId: run.assistantMessageId,
      snapshot: {
        content: run.content,
        status: 'streaming',
        seq: run.seq,
        ...(run.proposal
          ? { proposal: run.proposal }
          : {}),
      },
      running: true,
    }
  }

  private attachFinishedRun(runId: string): AiChatAttachResult | null {
    const sessions = this.requireSessions()
    const row = sessions.getRun(runId)
    if (!row)
      return null
    const message = sessions.findMessage(row.assistantMessageId)
    if (!message)
      return null
    return {
      runId: row.id,
      conversationId: row.conversationId,
      messageId: message.id,
      snapshot: snapshotFromMessage(message, row.seq),
      running: row.status === 'running',
    }
  }

  private attachLatest(conversationId: string): AiChatAttachResult | null {
    const sessions = this.requireSessions()
    const conversation = sessions.requireConversation(conversationId)
    const assistant = [...conversation.messages].reverse().find(message => message.role === 'assistant')
    if (!assistant)
      return null
    const latestRun = sessions.getLatestRunForMessage(assistant.id)
    return {
      runId: latestRun?.id ?? null,
      conversationId: conversation.id,
      messageId: assistant.id,
      snapshot: snapshotFromMessage(assistant, latestRun?.seq ?? 0),
      running: false,
    }
  }

  attach(input: AiChatAttachInput): AiChatAttachResult | null {
    const activeRun = input.runId
      ? this.active.get(input.runId)
      : input.conversationId
        ? this.activeRunForConversation(input.conversationId)
        : undefined
    if (activeRun)
      return this.activeSnapshot(activeRun)
    if (input.runId)
      return this.attachFinishedRun(input.runId)
    if (input.conversationId)
      return this.attachLatest(input.conversationId)
    return null
  }

  stop(input: AiChatStopInput): void {
    const run = input.runId
      ? this.active.get(input.runId)
      : input.conversationId
        ? this.activeRunForConversation(input.conversationId)
        : undefined
    if (!run)
      return
    run.controller.abort()
    this.finalizeRun(run, 'aborted', null, null, true)
  }

  async retry(input: AiChatRetryInput): Promise<AiChatRetryResult> {
    const sessions = this.requireSessions()
    const conversation = sessions.requireConversation(input.conversationId)
    const target = conversation.messages.find(message => message.id === input.messageId)
    if (!target || target.role !== 'assistant')
      throw new DomainError('AI_SESSION_NOT_FOUND')
    if (target.status !== 'error' && target.status !== 'aborted' && target.status !== 'interrupted')
      throw new DomainError('INVALID_AI_INPUT', { field: 'messageId' })
    const last = conversation.messages.at(-1)
    if (last && last.id !== target.id)
      throw new DomainError('INVALID_AI_INPUT', { field: 'messageId' })
    const userMessage = target.replyToId
      ? conversation.messages.find(message => message.id === target.replyToId)
      : undefined
    if (!userMessage || userMessage.role !== 'user')
      throw new DomainError('AI_SESSION_NOT_FOUND')
    const sceneId = userMessage.context?.sceneId ?? conversation.messages.find(message => message.context?.sceneId)?.context?.sceneId ?? ''
    if (!sceneId)
      throw new DomainError('AI_SESSION_NOT_FOUND')

    if (this.activeRunForConversation(conversation.id))
      throw new DomainError('AI_CHAT_BUSY')
    const config = await this.requireConfig()
    const state = await this.store.read()
    const script = requireScript(state, conversation.scriptId)
    requireScene(script, sceneId)
    await clearAiEditMessageLinks(this.store, [target.id])
    if (this.activeRunForConversation(conversation.id))
      throw new DomainError('AI_CHAT_BUSY')

    const now = nowIso()
    sessions.resetMessageForRetry(target.id, '', now)
    sessions.touchConversation(conversation.id, now)
    const history = buildHistory(sessions.listMessages(conversation.id), userMessage.id)
    const runId = this.startRun({
      conversationId: conversation.id,
      scriptId: conversation.scriptId,
      sceneId,
      selectionBlockIds: userMessage.context?.selectionBlockIds ?? [],
      skills: userMessage.skills ?? [],
      assistantMessageId: target.id,
      config,
      history,
    })
    return { runId, conversationId: conversation.id, messageId: target.id }
  }

  async shutdown(): Promise<void> {
    if (!this.sessions)
      return
    for (const run of [
      ...this.active.values(),
    ]) {
      run.controller.abort()
      this.finalizeRun(run, 'interrupted', null, null, false)
    }
  }
}
