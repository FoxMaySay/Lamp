/**
 * Main-process AI session engine: creates conversations/messages/runs, drives one active run per
 * conversation, throttles content persistence, broadcasts sequenced events and recovers on restart.
 *
 * A run outlives the page that started it. The renderer can re-attach at any time and receive a
 * snapshot plus buffered `seq` events; retries, continuations and the persisted queue (including
 * stale proposals) all finalize synchronously so the database never keeps a dangling streaming row.
 */

import type {
  AiChatAttachInput,
  AiChatAttachResult,
  AiChatCancelQueuedInput,
  AiChatCompactInput,
  AiChatCompactResult,
  AiChatDrainQueueInput,
  AiChatDrainQueueResult,
  AiChatEvent,
  AiChatEventBase,
  AiChatQueueInput,
  AiChatQueueResult,
  AiChatRetryInput,
  AiChatRetryResult,
  AiChatSendInput,
  AiChatSendResult,
  AiChatSnapshot,
  AiChatStopInput,
  AiConfigDto,
  AiLegacyConversationInput,
  ApiErrorName,
  ScriptAiCalledSkill,
  ScriptAiCompactionDto,
  ScriptAiContextDto,
  ScriptAiConversationDto,
  ScriptAiMessageDto,
  ScriptAiMessageStatus,
  ScriptAiProposalDto,
  ScriptAiRef,
  ScriptAiRetryMode,
  ScriptAiSkillUse,
  ScriptAiUsageDto,
} from '@shared/types'
import type { BrowserWindow } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import type { LocalStore, ScriptSceneRecord, StoreFile } from '../data/store'
import type { AiChatTurnEvent } from './ai-chat'
import type { ScriptAiHistoryMessage } from './ai-context'
import { fillPrompt, getScriptAiPrompts } from '@shared/ai/prompts'
import { estimateAiTokens } from '@shared/ai/tokens'
import { AI_CONVERSATION_TITLE_MAX_LENGTH } from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { normalizeStoredBlocks, scriptBlocksRevision } from '@shared/utils/script-blocks'
import { uuid7 } from '@shared/utils/uuid7'
import { calibrateAiTokens, resolveAiBudget, updateTokenCalibration } from './ai-budget'
import { runAiChatTurn } from './ai-chat'
import { aiRetryAdvice } from './ai-client'
import { ensureSceneDigest, runCompaction } from './ai-compact'
import { getAiConfig, resolveAiConfig } from './ai-config'
import { estimateHistoryPruneSavings, projectHistory, resolveTurnRefs } from './ai-context'
import { clearAiEditMessageLinks, linkLegacyAiEditMessages } from './ai-edits'
import { SCRIPT_AI_TOOL_NAME } from './ai-prompt'
import { AiSessionStore } from './ai-session'
import { buildSelectionText, resolveSkillRefs } from './ai-skills'
import { DomainError, toApiErrorPayload } from './errors'
import { getAppLocale } from './locale'
import { requireScene, requireScript } from './script-access'

const PERSIST_INTERVAL_MS = 400
const PERSIST_CHARS = 512
const TERMINAL_EVENT_COUNT = 2
const MAX_EVENT_BUFFER = 2000
const MAX_CONTINUE_OVERLAP = 400
const DEFAULT_MAX_RETRIES = 2
const MAX_RETRIES_CAP = 5
const MAX_RETRY_AFTER_MS = 60_000
const RETRY_BASE_DELAY_MS = 500
const MAX_RETRIES_PREFERENCE = 'ai.maxRetries'

interface ActiveRun {
  runId: string
  conversationId: string
  assistantMessageId: string
  userMessageId: string
  scriptId: string
  sceneId: string
  selectionBlockIds: string[]
  skills: ScriptAiSkillUse[]
  context: ScriptAiContextDto
  calledSkills: ScriptAiCalledSkill[]
  config: AiConfigDto
  maxRetries: number
  controller: AbortController
  seq: number
  content: string
  persistedLength: number
  flushTimer: ReturnType<typeof setTimeout> | null
  proposal?: ScriptAiProposalDto
  events: AiChatEvent[]
  retryCount: number
  usage?: ScriptAiUsageDto
  continueBase?: string
  continueHeld: string
  continueResolved: boolean
  overflowRetried: boolean
  calibrated: boolean
  finalized: boolean
}

interface StartRunInput {
  conversationId: string
  scriptId: string
  sceneId: string
  selectionBlockIds: string[]
  skills: ScriptAiSkillUse[]
  context: ScriptAiContextDto
  assistantMessageId: string
  userMessageId: string
  config: AiConfigDto
  maxRetries: number
  history: ScriptAiHistoryMessage[]
  /** Rebuilds the prompt history after a compaction checkpoint is added mid-run. */
  rebuildHistory?: () => ScriptAiHistoryMessage[]
  initialContent?: string
  continueBase?: string
}

type RunnerEvent
  = | AiChatTurnEvent
    | { type: 'status', status: ScriptAiMessageStatus }
    | { type: 'retry', attempt: number, maxRetries: number, delayMs: number }
    | { type: 'done' }
    | { type: 'error', name: ApiErrorName, message: string }

function resolveMaxRetries(preferences: Record<string, string>): number {
  const raw = preferences[MAX_RETRIES_PREFERENCE]
  if (raw === undefined)
    return DEFAULT_MAX_RETRIES
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed))
    return DEFAULT_MAX_RETRIES
  return Math.min(Math.max(parsed, 0), MAX_RETRIES_CAP)
}

function retryDelayMs(retryAfterMs: number | undefined, attempt: number): number {
  if (retryAfterMs !== undefined)
    return Math.min(Math.max(Math.round(retryAfterMs), 0), MAX_RETRY_AFTER_MS)
  return Math.min(MAX_RETRY_AFTER_MS, RETRY_BASE_DELAY_MS * 2 ** (attempt - 1))
}

function findContinueOverlap(base: string, held: string, final: boolean): number | null {
  const limit = Math.min(base.length, MAX_CONTINUE_OVERLAP)
  if (limit === 0)
    return 0
  let best = 0
  for (let length = Math.min(held.length, limit); length >= 0; length -= 1) {
    if (base.slice(base.length - length) === held.slice(0, length)) {
      best = length
      break
    }
  }
  if (!final && held.length < limit) {
    for (let length = held.length + 1; length <= limit; length += 1) {
      if (base.slice(base.length - length, base.length - length + held.length) === held)
        return null
    }
  }
  return best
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
    ...(message.context
      ? { context: message.context }
      : {}),
    ...(message.context?.calledSkills?.length
      ? { calledSkills: message.context.calledSkills }
      : {}),
  }
}

export class AiRunner {
  private readonly store: LocalStore
  private readonly getWindow: () => BrowserWindow | null
  private sessions: AiSessionStore | null = null
  private readonly active = new Map<string, ActiveRun>()
  private readonly compactionsInFlight = new Map<string, Promise<AiChatCompactResult>>()
  private readonly preparing = new Set<string>()
  private shuttingDown = false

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

  private conversationBusy(conversationId: string): boolean {
    return Boolean(this.activeRunForConversation(conversationId))
      || this.preparing.has(conversationId)
      || this.compactionsInFlight.has(conversationId)
  }

  private async withPreparing<T>(conversationId: string, action: () => Promise<T>): Promise<T> {
    if (this.conversationBusy(conversationId))
      throw new DomainError('AI_CHAT_BUSY')
    this.preparing.add(conversationId)
    try {
      return await action()
    }
    finally {
      this.preparing.delete(conversationId)
    }
  }

  private buildEvent(run: ActiveRun, event: RunnerEvent): AiChatEvent {
    run.seq += 1
    const base: AiChatEventBase = {
      runId: run.runId,
      conversationId: run.conversationId,
      messageId: run.assistantMessageId,
      seq: run.seq,
    }
    switch (event.type) {
      case 'delta':
        return { ...base, type: 'delta', text: event.text }
      case 'proposal':
        return { ...base, type: 'proposal', proposal: event.proposal }
      case 'status':
        return { ...base, type: 'status', status: event.status }
      case 'retry':
        return {
          ...base,
          type: 'retry',
          attempt: event.attempt,
          maxRetries: event.maxRetries,
          delayMs: event.delayMs,
        }
      case 'skill':
        return {
          ...base,
          type: 'skill',
          handle: event.handle,
          label: event.label,
        }
      case 'usage':
        return {
          ...base,
          type: 'usage',
          usage: event.usage,
        }
      case 'error':
        return {
          ...base,
          type: 'error',
          name: event.name,
          message: event.message,
        }
      default:
        return { ...base, type: 'done' }
    }
  }

  private emit(run: ActiveRun, event: RunnerEvent): void {
    if (run.finalized)
      return
    const payload = this.buildEvent(run, event)
    run.events.push(payload)
    if (run.events.length > MAX_EVENT_BUFFER)
      run.events.splice(0, run.events.length - MAX_EVENT_BUFFER)
    const window = this.getWindow()
    if (window && !window.isDestroyed())
      window.webContents.send('ai-chat:event', payload)
  }

  private broadcast(event: AiChatEvent): void {
    const window = this.getWindow()
    if (window && !window.isDestroyed())
      window.webContents.send('ai-chat:event', event)
  }

  private broadcastCompacting(conversationId: string, active: boolean): void {
    this.broadcast({
      runId: '',
      conversationId,
      messageId: '',
      seq: 0,
      type: 'compacting',
      active,
    })
  }

  private broadcastCompaction(compaction: ScriptAiCompactionDto): void {
    this.broadcast({
      runId: '',
      conversationId: compaction.conversationId,
      messageId: compaction.throughMessageId,
      seq: 0,
      type: 'compaction',
      compaction,
    })
  }

  private runHistoryFor(conversationId: string, throughMessageId: string): ScriptAiHistoryMessage[] {
    const sessions = this.requireSessions()
    return projectHistory(
      sessions.listMessages(conversationId),
      throughMessageId,
      sessions.listCompactions(conversationId),
    )
  }

  private calibrateRunUsage(run: ActiveRun, usage: ScriptAiUsageDto): void {
    const raw = run.context.tokens?.total
    if (typeof raw !== 'number' || raw <= 0)
      return
    void updateTokenCalibration(
      this.store,
      run.config.model,
      raw,
      usage,
      run.config.provider,
    )
  }

  private async autoCompactBeforeTurn(params: {
    conversationId: string
    userMessageId: string
    scriptId: string
    sceneId: string
    config: AiConfigDto
  }): Promise<void> {
    const budget = resolveAiBudget(params.config)
    if (!budget.autoCompact)
      return
    const sessions = this.requireSessions()
    const state = await this.store.read()
    const conversation = sessions.getConversation(params.conversationId)
    if (!conversation)
      return
    const ordered = conversation.messages.filter(message => message.status !== 'queued')
    const userIndex = ordered.findIndex(message => message.id === params.userMessageId)
    if (userIndex <= 0)
      return
    const userMessage = ordered[userIndex]
    if (!userMessage)
      return
    let previousRaw = 0
    let previousAt = ''
    for (let index = userIndex - 1; index >= 0; index -= 1) {
      const message = ordered[index]
      const total = message?.context?.tokens?.total
      if (message && typeof total === 'number' && total > 0) {
        previousRaw = total
        previousAt = message.updatedAt
        break
      }
    }
    if (previousRaw <= 0)
      return
    const latestCompaction = sessions.listCompactions(params.conversationId).at(-1)
    if (latestCompaction && previousAt !== '' && latestCompaction.createdAt >= previousAt) {
      const savedRaw = Math.max(0, latestCompaction.tokensBefore - latestCompaction.tokensAfter)
      previousRaw = Math.max(0, previousRaw - savedRaw)
    }
    const previousReply = ordered[userIndex - 1]?.role === 'assistant'
      ? ordered[userIndex - 1]
      : undefined
    const replyTokens = previousReply
      ? estimateAiTokens(previousReply.content) + (previousReply.proposal ? 60 : 0)
      : 0
    const addition = estimateAiTokens(userMessage.content)
      + (userMessage.skills ?? []).reduce((total, skill) => total + estimateAiTokens(skill.expanded) + 24, 0)
      + replyTokens
    const projected = calibrateAiTokens(previousRaw + addition, state.preferences, params.config.model)
    if (projected < budget.thresholdTokens)
      return
    const locale = await getAppLocale(this.store)
    const pendingHistory = this.runHistoryFor(params.conversationId, params.userMessageId)
    const pruneSavings = estimateHistoryPruneSavings(pendingHistory, locale)
    if (pruneSavings > 0) {
      const projectedAfterL1 = calibrateAiTokens(
        Math.max(0, previousRaw - pruneSavings) + addition,
        state.preferences,
        params.config.model,
      )
      if (projectedAfterL1 < budget.thresholdTokens)
        return
    }
    this.broadcastCompacting(params.conversationId, true)
    try {
      const outcome = await runCompaction({
        sessions,
        conversationId: params.conversationId,
        config: params.config,
        locale,
        instructions: '',
        beforeMessageId: params.userMessageId,
      })
      if (outcome.compaction)
        this.broadcastCompaction(outcome.compaction)
      await ensureSceneDigest({
        store: this.store,
        state,
        scriptId: params.scriptId,
        sceneId: params.sceneId,
        config: params.config,
        locale,
      })
    }
    catch (cause) {
      console.error('[ai-runner] 自动压缩上下文失败：', cause)
    }
    finally {
      this.broadcastCompacting(params.conversationId, false)
    }
  }

  private async recoverFromOverflow(run: ActiveRun): Promise<{ recovered: boolean }> {
    let compacted = false
    try {
      const locale = await getAppLocale(this.store)
      const outcome = await runCompaction({
        sessions: this.requireSessions(),
        conversationId: run.conversationId,
        config: run.config,
        locale,
        instructions: '',
        beforeMessageId: run.userMessageId,
        signal: run.controller.signal,
      })
      if (outcome.compaction) {
        compacted = true
        this.broadcastCompaction(outcome.compaction)
      }
    }
    catch (cause) {
      console.error('[ai-runner] 溢出后压缩上下文失败：', cause)
    }
    let digestCreated = false
    try {
      const state = await this.store.read()
      const locale = await getAppLocale(this.store)
      digestCreated = await ensureSceneDigest({
        store: this.store,
        state,
        scriptId: run.scriptId,
        sceneId: run.sceneId,
        config: run.config,
        locale,
        signal: run.controller.signal,
      })
    }
    catch (cause) {
      console.error('[ai-runner] 长场次摘要化失败：', cause)
    }
    return { recovered: compacted || digestCreated }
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

  private appendRawDelta(run: ActiveRun, text: string, emitEvent = true): void {
    if (text === '')
      return
    run.content += text
    if (emitEvent)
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

  private releaseContinueHeld(run: ActiveRun, final: boolean, emitEvent = true): void {
    if (run.continueBase === undefined || run.continueResolved)
      return
    const overlap = findContinueOverlap(run.continueBase, run.continueHeld, final)
    if (overlap === null)
      return
    run.continueResolved = true
    const rest = run.continueHeld.slice(overlap)
    run.continueHeld = ''
    if (rest !== '')
      this.appendRawDelta(run, rest, emitEvent)
  }

  private appendDelta(run: ActiveRun, text: string): void {
    if (run.continueBase !== undefined && !run.continueResolved) {
      run.continueHeld += text
      this.releaseContinueHeld(run, false)
      return
    }
    this.appendRawDelta(run, text)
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
    this.releaseContinueHeld(run, true, broadcast)
    const sessions = this.requireSessions()
    this.clearFlushTimer(run)
    const now = nowIso()
    const finalSeq = run.seq + (broadcast
      ? TERMINAL_EVENT_COUNT
      : 0)
    sessions.updateMessageContent(run.assistantMessageId, run.content, now)
    sessions.updateMessageStatus(run.assistantMessageId, status, errorName, now)
    if (run.retryCount > 0)
      sessions.updateMessageUsage(run.assistantMessageId, { retryCount: run.retryCount }, now)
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
    if (!this.shuttingDown) {
      void this.drainNextQueued(run.conversationId, run.config, run.maxRetries).catch((cause) => {
        console.error('[ai-runner] 取下一条排队消息失败：', cause)
      })
    }
  }

  private discardRun(run: ActiveRun): void {
    run.finalized = true
    this.clearFlushTimer(run)
    this.active.delete(run.runId)
    run.controller.abort()
  }

  private startRun(input: StartRunInput): string {
    const sessions = this.requireSessions()
    const runId = uuid7()
    sessions.insertRun(runId, input.conversationId, input.assistantMessageId, nowIso())
    const initial = input.initialContent ?? ''
    const calledSkills = [
      ...(input.context.calledSkills ?? []),
    ]
    const run: ActiveRun = {
      runId,
      conversationId: input.conversationId,
      assistantMessageId: input.assistantMessageId,
      userMessageId: input.userMessageId,
      scriptId: input.scriptId,
      sceneId: input.sceneId,
      selectionBlockIds: input.selectionBlockIds,
      skills: input.skills,
      context: {
        ...input.context,
        ...(calledSkills.length > 0
          ? { calledSkills }
          : {}),
      },
      calledSkills,
      config: input.config,
      maxRetries: input.maxRetries,
      controller: new AbortController(),
      seq: 0,
      content: initial,
      persistedLength: initial.length,
      flushTimer: null,
      events: [],
      retryCount: 0,
      ...(input.continueBase !== undefined
        ? { continueBase: input.continueBase }
        : {}),
      continueHeld: '',
      continueResolved: input.continueBase === undefined,
      overflowRetried: false,
      calibrated: false,
      finalized: false,
    }
    this.active.set(runId, run)
    void this.execute(run, input.history, input.rebuildHistory)
    return runId
  }

  private recordCalledSkill(run: ActiveRun, event: Extract<AiChatTurnEvent, { type: 'skill' }>): void {
    if (run.finalized)
      return
    const lower = event.handle.toLowerCase()
    if (!run.calledSkills.some(skill => skill.handle.toLowerCase() === lower)) {
      run.calledSkills.push({ handle: event.handle, label: event.label })
      run.context = {
        ...run.context,
        calledSkills: [...run.calledSkills],
      }
      this.requireSessions().updateMessageContext(run.assistantMessageId, run.context)
    }
    this.emit(run, event)
  }

  private recordContext(run: ActiveRun, context: ScriptAiContextDto): void {
    if (run.finalized)
      return
    const merged: ScriptAiContextDto = {
      ...context,
      ...(run.calledSkills.length > 0
        ? {
            calledSkills: [...run.calledSkills],
          }
        : {}),
    }
    run.context = merged
    const sessions = this.requireSessions()
    sessions.updateMessageContext(run.assistantMessageId, merged)
    const { calledSkills: _calledSkills, ...userContext } = merged
    sessions.updateMessageContext(run.userMessageId, userContext)
  }

  private recordUsage(run: ActiveRun, usage: ScriptAiUsageDto): void {
    if (run.finalized)
      return
    if (!run.calibrated) {
      run.calibrated = true
      this.calibrateRunUsage(run, usage)
    }
    const merged: ScriptAiUsageDto = {
      ...run.usage,
      ...usage,
    }
    run.usage = merged
    this.requireSessions().updateMessageUsage(run.assistantMessageId, merged)
    this.emit(run, { type: 'usage', usage: merged })
  }

  private waitRetryDelay(run: ActiveRun, delayMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (run.controller.signal.aborted) {
        resolve(true)
        return
      }
      let timer: ReturnType<typeof setTimeout> | null = null
      const clear = (): void => {
        if (timer) {
          clearTimeout(timer)
          timer = null
        }
      }
      const onAbort = (): void => {
        clear()
        resolve(true)
      }
      timer = setTimeout(() => {
        clear()
        run.controller.signal.removeEventListener('abort', onAbort)
        resolve(false)
      }, delayMs)
      run.controller.signal.addEventListener('abort', onAbort, { once: true })
    })
  }

  private async execute(
    run: ActiveRun,
    initialHistory: ScriptAiHistoryMessage[],
    rebuildHistory?: () => ScriptAiHistoryMessage[],
  ): Promise<void> {
    let retries = 0
    let history = initialHistory
    while (true) {
      try {
        await runAiChatTurn({
          store: this.store,
          scriptId: run.scriptId,
          sceneId: run.sceneId,
          selectionBlockIds: run.selectionBlockIds,
          refs: run.context.refs ?? [],
          mountedSkills: run.skills,
          history,
          messageId: run.assistantMessageId,
          config: run.config,
          signal: run.controller.signal,
          emit: (event) => {
            if (run.finalized)
              return
            if (event.type === 'delta') {
              this.appendDelta(run, event.text)
              return
            }
            if (event.type === 'skill') {
              this.recordCalledSkill(run, event)
              return
            }
            if (event.type === 'context') {
              this.recordContext(run, event.context)
              return
            }
            if (event.type === 'usage') {
              this.recordUsage(run, event.usage)
              return
            }
            run.proposal = event.proposal
            this.emit(run, event)
          },
        })
        if (run.finalized)
          return
        this.releaseContinueHeld(run, true)
        if (run.finalized)
          return
        this.finalizeRun(run, run.controller.signal.aborted
          ? 'aborted'
          : 'done', null, null, true)
        return
      }
      catch (cause) {
        if (run.finalized)
          return
        if (run.controller.signal.aborted) {
          this.finalizeRun(run, 'aborted', null, null, true)
          return
        }
        if (
          cause instanceof DomainError
          && cause.apiName === 'AI_CONTEXT_OVERFLOW'
          && !run.overflowRetried
          && run.content.length === 0
          && !run.proposal
        ) {
          run.overflowRetried = true
          this.broadcastCompacting(run.conversationId, true)
          let recovered = false
          try {
            const result = await this.recoverFromOverflow(run)
            recovered = result.recovered
          }
          finally {
            if (!run.finalized)
              this.broadcastCompacting(run.conversationId, false)
          }
          if (run.finalized)
            return
          if (run.controller.signal.aborted) {
            this.finalizeRun(run, 'aborted', null, null, true)
            return
          }
          if (recovered) {
            history = rebuildHistory
              ? rebuildHistory()
              : this.runHistoryFor(run.conversationId, run.userMessageId)
            continue
          }
        }
        const advice = aiRetryAdvice(cause)
        const limit = advice.timeout
          ? Math.min(run.maxRetries, 1)
          : run.maxRetries
        const canRetry = advice.retryable
          && run.content.length === 0
          && !run.proposal
          && retries < limit
        if (canRetry) {
          retries += 1
          run.retryCount = retries
          const delayMs = retryDelayMs(advice.retryAfterMs, retries)
          this.emit(run, {
            type: 'retry',
            attempt: retries,
            maxRetries: limit,
            delayMs,
          })
          const aborted = await this.waitRetryDelay(run, delayMs)
          if (aborted || run.finalized) {
            if (!run.finalized)
              this.finalizeRun(run, 'aborted', null, null, true)
            return
          }
          continue
        }
        const failure = toApiErrorPayload(cause)
        if (run.content.length > 0 || run.proposal)
          this.finalizeRun(run, 'interrupted', failure.name, failure.message, true)
        else
          this.finalizeRun(run, 'error', failure.name, failure.message, true)
        return
      }
    }
  }

  private async requireConfig(): Promise<AiConfigDto> {
    const stored = await getAiConfig(this.store)
    const config = resolveAiConfig(stored)
    if (!config)
      throw new DomainError('AI_NOT_CONFIGURED')
    return config
  }

  private buildTurnContext(
    input: { sceneId: string, selectionBlockIds: string[], refs?: ScriptAiRef[] },
    scene: ScriptSceneRecord,
    refs: ScriptAiRef[],
  ): ScriptAiContextDto {
    const baseRevision = scriptBlocksRevision(normalizeStoredBlocks(scene.blocks))
    const context: ScriptAiContextDto = {
      sceneId: input.sceneId,
      sceneTitle: scene.title,
      selectionBlockIds: [...input.selectionBlockIds],
      baseRevision,
    }
    if (refs.length > 0)
      context.refs = refs
    return context
  }

  private resolveTurnSkills(
    state: StoreFile,
    scene: ScriptSceneRecord,
    selectionBlockIds: string[],
    skillRefs: AiChatSendInput['skillRefs'],
  ): ScriptAiSkillUse[] {
    return resolveSkillRefs(state.skills, skillRefs, {
      selection: buildSelectionText(normalizeStoredBlocks(scene.blocks), selectionBlockIds),
      sceneTitle: scene.title,
      sceneLocation: scene.location,
    })
  }

  private insertTurnMessages(
    input: AiChatSendInput,
    conversationId: string,
    context: ScriptAiContextDto,
    now: string,
    skillUses: ScriptAiSkillUse[],
  ): { userMessage: ScriptAiMessageDto, assistantMessage: ScriptAiMessageDto } {
    const sessions = this.requireSessions()
    const userMessage = sessions.insertMessage({
      id: uuid7(),
      conversationId,
      role: 'user',
      content: input.text,
      status: 'done',
      context,
      skills: skillUses,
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
    const skillUses = this.resolveTurnSkills(state, scene, input.selectionBlockIds, input.skillRefs)
    const copy = getScriptAiPrompts(await getAppLocale(this.store))
    const resolvedRefs = resolveTurnRefs(script, input.refs ?? [], copy)

    let conversation: ScriptAiConversationDto
    if (input.conversationId) {
      conversation = sessions.requireConversation(input.conversationId)
      if (conversation.scriptId !== input.scriptId)
        throw new DomainError('AI_SESSION_NOT_FOUND')
      if (this.conversationBusy(conversation.id))
        throw new DomainError('AI_CHAT_BUSY')
    }
    else {
      const title = (input.text.slice(0, 20) || skillUses[0]?.label || '').slice(0, AI_CONVERSATION_TITLE_MAX_LENGTH)
      conversation = sessions.createConversation(input.scriptId, title)
    }

    const targetConversation = conversation
    return this.withPreparing(targetConversation.id, async () => {
      const now = nowIso()
      const context = this.buildTurnContext(input, scene, resolvedRefs)
      const { userMessage, assistantMessage } = this.insertTurnMessages(input, targetConversation.id, context, now, skillUses)
      sessions.touchConversation(targetConversation.id, now)
      await this.autoCompactBeforeTurn({
        conversationId: targetConversation.id,
        userMessageId: userMessage.id,
        scriptId: input.scriptId,
        sceneId: input.sceneId,
        config,
      })
      const history = this.runHistoryFor(targetConversation.id, userMessage.id)
      const runId = this.startRun({
        conversationId: targetConversation.id,
        scriptId: input.scriptId,
        sceneId: input.sceneId,
        selectionBlockIds: input.selectionBlockIds,
        skills: skillUses,
        context,
        assistantMessageId: assistantMessage.id,
        userMessageId: userMessage.id,
        config,
        maxRetries: resolveMaxRetries(state.preferences),
        history,
        rebuildHistory: () => this.runHistoryFor(targetConversation.id, userMessage.id),
      })
      return {
        conversationId: targetConversation.id,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
        runId,
      }
    })
  }

  async compact(input: AiChatCompactInput): Promise<AiChatCompactResult> {
    const sessions = this.requireSessions()
    const conversation = sessions.requireConversation(input.conversationId)
    if (this.activeRunForConversation(conversation.id) || this.preparing.has(conversation.id))
      throw new DomainError('AI_CHAT_BUSY')
    const inFlight = this.compactionsInFlight.get(conversation.id)
    if (inFlight)
      return inFlight
    const promise = this.runManualCompaction(conversation, input.instructions ?? '')
    this.compactionsInFlight.set(conversation.id, promise)
    try {
      return await promise
    }
    finally {
      if (this.compactionsInFlight.get(conversation.id) === promise)
        this.compactionsInFlight.delete(conversation.id)
    }
  }

  private async runManualCompaction(
    conversation: ScriptAiConversationDto,
    instructions: string,
  ): Promise<AiChatCompactResult> {
    const sessions = this.requireSessions()
    const config = await this.requireConfig()
    const locale = await getAppLocale(this.store)
    this.broadcastCompacting(conversation.id, true)
    try {
      const outcome = await runCompaction({
        sessions,
        conversationId: conversation.id,
        config,
        locale,
        instructions,
        force: true,
      })
      if (outcome.compaction)
        this.broadcastCompaction(outcome.compaction)
      const sceneId = [...conversation.messages]
        .reverse()
        .find(message => message.context?.sceneId)
        ?.context
        ?.sceneId
      if (sceneId) {
        try {
          const state = await this.store.read()
          await ensureSceneDigest({
            store: this.store,
            state,
            scriptId: conversation.scriptId,
            sceneId,
            config,
            locale,
          })
        }
        catch (cause) {
          console.error('[ai-runner] 长场次摘要化失败：', cause)
        }
      }
      return { compaction: outcome.compaction }
    }
    finally {
      this.broadcastCompacting(conversation.id, false)
    }
  }

  async queue(input: AiChatQueueInput): Promise<AiChatQueueResult> {
    const sessions = this.requireSessions()
    const state = await this.store.read()
    const script = requireScript(state, input.scriptId)
    const scene = requireScene(script, input.sceneId)
    const conversation = sessions.requireConversation(input.conversationId)
    if (conversation.scriptId !== input.scriptId)
      throw new DomainError('AI_SESSION_NOT_FOUND')
    const skillUses = this.resolveTurnSkills(state, scene, input.selectionBlockIds, input.skillRefs)
    const copy = getScriptAiPrompts(await getAppLocale(this.store))
    const resolvedRefs = resolveTurnRefs(script, input.refs ?? [], copy)
    const now = nowIso()
    const context = this.buildTurnContext(input, scene, resolvedRefs)
    const userMessage = sessions.insertMessage({
      id: uuid7(),
      conversationId: conversation.id,
      role: 'user',
      content: input.text,
      status: 'queued',
      context,
      skills: skillUses,
      createdAt: now,
      updatedAt: now,
    })
    sessions.touchConversation(conversation.id, now)
    return {
      conversationId: conversation.id,
      userMessageId: userMessage.id,
    }
  }

  cancelQueued(input: AiChatCancelQueuedInput): void {
    const sessions = this.requireSessions()
    sessions.requireConversation(input.conversationId)
    sessions.deleteQueuedMessage(input.conversationId, input.messageId)
  }

  async drainQueue(input: AiChatDrainQueueInput): Promise<AiChatDrainQueueResult> {
    const sessions = this.requireSessions()
    sessions.requireConversation(input.conversationId)
    if (this.conversationBusy(input.conversationId))
      return { runId: null }
    const config = await this.requireConfig()
    const state = await this.store.read()
    const runId = await this.drainNextQueued(input.conversationId, config, resolveMaxRetries(state.preferences))
    return { runId }
  }

  private async drainNextQueued(conversationId: string, config: AiConfigDto, maxRetries: number): Promise<string | null> {
    if (this.shuttingDown)
      return null
    if (this.conversationBusy(conversationId))
      return null
    const sessions = this.requireSessions()
    const conversation = sessions.getConversation(conversationId)
    if (!conversation)
      return null
    let queued = sessions.findNextQueued(conversationId)
    let sceneId = ''
    while (queued) {
      sceneId = queued.context?.sceneId ?? ''
      if (sceneId)
        break
      sessions.deleteQueuedMessage(conversationId, queued.id)
      queued = sessions.findNextQueued(conversationId)
    }
    if (!queued)
      return null
    this.preparing.add(conversationId)
    try {
      const context = queued.context ?? {}
      const now = nowIso()
      if (!sessions.promoteQueuedMessage(queued.id, now))
        return null
      const assistantMessage = sessions.insertMessage({
        id: uuid7(),
        conversationId,
        role: 'assistant',
        content: '',
        status: 'streaming',
        replyToId: queued.id,
        context,
        createdAt: now,
        updatedAt: now,
      })
      const userMessage = sessions.requireMessage(queued.id)
      sessions.touchConversation(conversationId, now)
      await this.autoCompactBeforeTurn({
        conversationId,
        userMessageId: queued.id,
        scriptId: conversation.scriptId,
        sceneId,
        config,
      })
      if (this.shuttingDown)
        return null
      const history = this.runHistoryFor(conversationId, queued.id)
      return this.startRun({
        conversationId,
        scriptId: conversation.scriptId,
        sceneId,
        selectionBlockIds: context.selectionBlockIds ?? [],
        skills: userMessage.skills ?? [],
        context,
        assistantMessageId: assistantMessage.id,
        userMessageId: queued.id,
        config,
        maxRetries,
        history,
        rebuildHistory: () => this.runHistoryFor(conversationId, queued.id),
      })
    }
    finally {
      this.preparing.delete(conversationId)
    }
  }

  private activeSnapshot(run: ActiveRun, lastSeq?: number): AiChatAttachResult {
    const firstSeq = run.events[0]?.seq
    const contiguous = lastSeq !== undefined
      && lastSeq < run.seq
      && (firstSeq === undefined || firstSeq <= lastSeq + 1)
    const replay = contiguous
      ? run.events.filter(event => event.seq > lastSeq)
      : []
    const snapshot: AiChatSnapshot = {
      content: run.content,
      status: 'streaming',
      seq: run.seq,
    }
    if (run.proposal)
      snapshot.proposal = run.proposal
    if (run.usage || run.retryCount > 0) {
      snapshot.usage = {
        ...run.usage,
        ...(run.retryCount > 0
          ? { retryCount: run.retryCount }
          : {}),
      }
    }
    if (Object.keys(run.context).length > 0)
      snapshot.context = { ...run.context }
    if (run.calledSkills.length > 0)
      snapshot.calledSkills = [...run.calledSkills]
    const result: AiChatAttachResult = {
      runId: run.runId,
      conversationId: run.conversationId,
      messageId: run.assistantMessageId,
      snapshot,
      running: true,
    }
    if (replay.length > 0)
      result.replay = replay
    return result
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
    const assistant = [...conversation.messages].reverse().find(message => message.role === 'assistant' && message.status !== 'queued')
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
      return this.activeSnapshot(activeRun, input.lastSeq)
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
    const mode: ScriptAiRetryMode = input.mode ?? 'regenerate'
    const conversation = sessions.requireConversation(input.conversationId)
    const target = conversation.messages.find(message => message.id === input.messageId)
    if (!target || target.role !== 'assistant')
      throw new DomainError('AI_SESSION_NOT_FOUND')

    const retryableStatus = target.status === 'error' || target.status === 'aborted' || target.status === 'interrupted'
    const staleDone = target.status === 'done' && target.proposal?.status === 'stale'
    if (mode === 'continue') {
      if (!retryableStatus || target.proposal?.status === 'pending')
        throw new DomainError('INVALID_AI_INPUT', { field: 'mode' })
    }
    else if (!retryableStatus && !staleDone) {
      throw new DomainError('INVALID_AI_INPUT', { field: 'messageId' })
    }

    const last = [...conversation.messages].reverse().find(message => message.status !== 'queued')
    if (last && last.id !== target.id)
      throw new DomainError('INVALID_AI_INPUT', { field: 'messageId' })
    const userMessage = target.replyToId
      ? conversation.messages.find(message => message.id === target.replyToId)
      : undefined
    if (!userMessage || userMessage.role !== 'user')
      throw new DomainError('AI_SESSION_NOT_FOUND')
    const sceneId = userMessage.context?.sceneId ?? target.context?.sceneId ?? conversation.messages.find(message => message.context?.sceneId)?.context?.sceneId ?? ''
    if (!sceneId)
      throw new DomainError('AI_SESSION_NOT_FOUND')

    if (this.conversationBusy(conversation.id))
      throw new DomainError('AI_CHAT_BUSY')
    const config = await this.requireConfig()
    const state = await this.store.read()
    const script = requireScript(state, conversation.scriptId)
    requireScene(script, sceneId)
    if (this.conversationBusy(conversation.id))
      throw new DomainError('AI_CHAT_BUSY')

    return this.withPreparing(conversation.id, async () => {
      const now = nowIso()
      const maxRetries = resolveMaxRetries(state.preferences)
      if (mode === 'continue') {
        const lastRun = sessions.getLatestRunForMessage(target.id)
        const baseContext = target.context ?? userMessage.context ?? { sceneId }
        const nextContext: ScriptAiContextDto = {
          ...baseContext,
          ...(lastRun
            ? { continuedFrom: lastRun.id }
            : {}),
        }
        sessions.markMessageForContinue(target.id, nextContext, now)
        sessions.touchConversation(conversation.id, now)
        await this.autoCompactBeforeTurn({
          conversationId: conversation.id,
          userMessageId: userMessage.id,
          scriptId: conversation.scriptId,
          sceneId,
          config,
        })
        const locale = await getAppLocale(this.store)
        const continueInstruction = fillPrompt(getScriptAiPrompts(locale).continueInstruction, { tool: SCRIPT_AI_TOOL_NAME })
        const buildContinueHistory = (): ScriptAiHistoryMessage[] => {
          const entries = this.runHistoryFor(conversation.id, target.id)
          entries.push({ role: 'user', content: continueInstruction })
          return entries
        }
        const history = buildContinueHistory()
        const runId = this.startRun({
          conversationId: conversation.id,
          scriptId: conversation.scriptId,
          sceneId,
          selectionBlockIds: userMessage.context?.selectionBlockIds ?? [],
          skills: userMessage.skills ?? [],
          context: nextContext,
          assistantMessageId: target.id,
          userMessageId: userMessage.id,
          config,
          maxRetries,
          history,
          rebuildHistory: buildContinueHistory,
          initialContent: target.content,
          continueBase: target.content,
        })
        return { runId, conversationId: conversation.id, messageId: target.id }
      }

      await clearAiEditMessageLinks(this.store, [target.id])
      sessions.resetMessageForRetry(target.id, '', now)
      const retryContext: ScriptAiContextDto = {
        ...(target.context ?? userMessage.context ?? { sceneId }),
      }
      delete retryContext.calledSkills
      sessions.updateMessageContext(target.id, retryContext)
      sessions.touchConversation(conversation.id, now)
      await this.autoCompactBeforeTurn({
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        scriptId: conversation.scriptId,
        sceneId,
        config,
      })
      const history = this.runHistoryFor(conversation.id, userMessage.id)
      const runId = this.startRun({
        conversationId: conversation.id,
        scriptId: conversation.scriptId,
        sceneId,
        selectionBlockIds: userMessage.context?.selectionBlockIds ?? [],
        skills: userMessage.skills ?? [],
        context: retryContext,
        assistantMessageId: target.id,
        userMessageId: userMessage.id,
        config,
        maxRetries,
        history,
        rebuildHistory: () => this.runHistoryFor(conversation.id, userMessage.id),
      })
      return { runId, conversationId: conversation.id, messageId: target.id }
    })
  }

  async shutdown(): Promise<void> {
    if (!this.sessions)
      return
    this.shuttingDown = true
    for (const run of [
      ...this.active.values(),
    ]) {
      run.controller.abort()
      this.finalizeRun(run, 'interrupted', null, null, false)
    }
  }
}
