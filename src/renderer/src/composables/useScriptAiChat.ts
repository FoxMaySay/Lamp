/**
 * Right-rail AI chat state projected from the main-process session engine: conversations, messages,
 * streaming run events, queue, stop / retry / continue and proposal actions.
 *
 * History lives in SQLite and runs outlive this component. The view loads conversations once, then
 * keeps every message aligned through `attach` snapshots plus `seq`-ordered events; leaving the
 * writing page no longer aborts a reply, and remounting restores it from the snapshot.
 */

import type {
  ScriptAiApplyResult,
  ScriptAiBridge,
  ScriptAiCompactFailure,
  ScriptAiCompaction,
  ScriptAiCompactResult,
  ScriptAiConversation,
  ScriptAiMessage,
  ScriptAiProposal,
  ScriptAiQueuedMessage,
  ScriptAiRetryMode,
  ScriptAiSendFailure,
  ScriptAiUndoResult,
} from '@renderer/types/script-ai'
import type {
  AiChatAttachInput,
  AiChatAttachResult,
  AiChatEvent,
  AiChatSkillRef,
  AiChatSnapshot,
  ScriptAiCompactionDto,
  ScriptAiConversationDto,
  ScriptAiMessageDto,
  ScriptAiProposalDto,
  ScriptAiRef,
} from '@shared/types'
import { scriptAiErrorKeyByName, scriptAiErrorName, subscribeAiChatEvents } from '@renderer/utils/ai-chat-transport'
import { createScriptAiClient } from '@renderer/utils/script-ai-api'
import {
  isLegacyChatMigrated,
  markLegacyChatMigrated,
  readActiveConversationId,
  readLegacyScriptAiStore,
  writeActiveConversationId,
} from '@renderer/utils/script-ai-storage'
import { AI_CONVERSATION_TITLE_MAX_LENGTH } from '@shared/types'
import { computed, onMounted, onScopeDispose, ref } from 'vue'

export interface ScriptAiChatOptions {
  scriptId: string
  bridge: ScriptAiBridge
}

type ScriptAiSendResult = { ok: true, queued?: boolean } | { ok: false, reason: ScriptAiSendFailure }

const MAX_BUFFERED_EVENTS = 2000

function mapProposal(proposal: ScriptAiProposalDto): ScriptAiProposal {
  const mapped: ScriptAiProposal = {
    id: proposal.id,
    mode: proposal.mode,
    blocks: proposal.blocks.map(block => ({ ...block })),
    targetBlockIds: [...proposal.targetBlockIds],
    sceneId: proposal.sceneId,
    status: proposal.status,
  }
  if (proposal.applyId)
    mapped.applyId = proposal.applyId
  return mapped
}

function mapMessage(dto: ScriptAiMessageDto): ScriptAiMessage {
  const message: ScriptAiMessage = {
    id: dto.id,
    conversationId: dto.conversationId,
    role: dto.role,
    content: dto.content,
    status: dto.status,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  }
  if (dto.replyToId)
    message.replyToId = dto.replyToId
  if (dto.errorName) {
    message.errorName = dto.errorName
    message.errorKey = scriptAiErrorKeyByName(dto.errorName)
  }
  if (dto.skills)
    message.skills = dto.skills.map(skill => ({ ...skill }))
  if (dto.proposal)
    message.proposal = mapProposal(dto.proposal)
  if (dto.usage)
    message.usage = { ...dto.usage }
  if (dto.context)
    message.context = { ...dto.context }
  return message
}

function mapCompaction(dto: ScriptAiCompactionDto): ScriptAiCompaction {
  return { ...dto }
}

function mapConversation(dto: ScriptAiConversationDto): ScriptAiConversation {
  return {
    id: dto.id,
    scriptId: dto.scriptId,
    title: dto.title,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    messages: dto.messages.map(mapMessage),
    compactions: (dto.compactions ?? []).map(mapCompaction),
    activeRunId: dto.activeRunId,
  }
}

function applySnapshotFields(message: ScriptAiMessage, snapshot: AiChatSnapshot): void {
  message.content = snapshot.content
  message.status = snapshot.status
  message.proposal = snapshot.proposal
    ? mapProposal(snapshot.proposal)
    : undefined
  message.usage = snapshot.usage
    ? { ...snapshot.usage }
    : undefined
  message.errorName = snapshot.errorName
  message.errorKey = snapshot.errorName
    ? scriptAiErrorKeyByName(snapshot.errorName)
    : undefined
  if (snapshot.context)
    message.context = { ...snapshot.context }
  if (snapshot.calledSkills && snapshot.calledSkills.length > 0) {
    message.context = {
      ...(message.context ?? {}),
      calledSkills: snapshot.calledSkills.map(skill => ({ ...skill })),
    }
  }
  message.retrying = undefined
  message.updatedAt = new Date().toISOString()
}

function sendFailureReason(error: unknown): ScriptAiSendFailure {
  const name = scriptAiErrorName(error)
  if (name === 'AI_CHAT_BUSY')
    return 'busy'
  if (name === 'AI_NOT_CONFIGURED')
    return 'not-configured'
  if (name === 'AI_INPUT_TOO_LONG')
    return 'too-long'
  if (name === 'AI_SESSION_NOT_FOUND')
    return 'session-missing'
  if (name === 'SCRIPT_SCENE_NOT_FOUND')
    return 'scene-missing'
  if (name === 'INVALID_AI_INPUT')
    return 'invalid'
  if (name === 'AI_SKILL_EXPANDED_TOO_LONG')
    return 'skill-too-long'
  if (name === 'SKILL_NOT_FOUND')
    return 'skill-missing'
  return 'failed'
}

export function useScriptAiChat(options: ScriptAiChatOptions) {
  const { scriptId, bridge } = options
  const client = createScriptAiClient()

  const conversations = ref<ScriptAiConversation[]>([])
  const activeId = ref<string | null>(null)
  const sending = ref(false)
  const compacting = ref(false)

  const activeConversation = computed<ScriptAiConversation | null>(
    () => conversations.value.find(conversation => conversation.id === activeId.value) ?? null,
  )
  const messages = computed<ScriptAiMessage[]>(() =>
    (activeConversation.value?.messages ?? []).filter(message => message.status !== 'queued'),
  )
  const queued = computed<ScriptAiQueuedMessage[]>(() =>
    (activeConversation.value?.messages ?? [])
      .filter(message => message.role === 'user' && message.status === 'queued')
      .map(message => ({
        id: message.id,
        text: message.content,
        skills: message.skills ?? [],
      })),
  )
  const streaming = computed(() =>
    sending.value || messages.value.some(message => message.status === 'streaming'),
  )
  const sceneScope = bridge.scope

  const runState = new Map<string, { runId: string, seq: number }>()
  const eventBuffers = new Map<string, AiChatEvent[]>()
  const resyncingRuns = new Set<string>()
  let unsubscribe: (() => void) | null = null
  let deciding = false

  function findConversation(id: string): ScriptAiConversation | undefined {
    return conversations.value.find(conversation => conversation.id === id)
  }

  function findMessageById(messageId: string): { conversation: ScriptAiConversation, message: ScriptAiMessage } | null {
    for (const conversation of conversations.value) {
      const message = conversation.messages.find(item => item.id === messageId)
      if (message)
        return { conversation, message }
    }
    return null
  }

  function upsertConversation(dto: ScriptAiConversationDto): ScriptAiConversation | null {
    const mapped = mapConversation(dto)
    const index = conversations.value.findIndex(conversation => conversation.id === mapped.id)
    if (index >= 0)
      conversations.value.splice(index, 1, mapped)
    else
      conversations.value.unshift(mapped)
    return findConversation(mapped.id) ?? null
  }

  function upsertCompaction(conversation: ScriptAiConversation, compaction: ScriptAiCompactionDto): void {
    const mapped = mapCompaction(compaction)
    const index = conversation.compactions.findIndex(item => item.id === mapped.id)
    if (index >= 0) {
      conversation.compactions.splice(index, 1, mapped)
      return
    }
    conversation.compactions.push(mapped)
    conversation.compactions.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
  }

  async function refreshConversation(conversationId: string): Promise<void> {
    const dto = await client.sessions.get(conversationId)
    upsertConversation(dto)
  }

  function clearActiveRun(conversationId: string, runId: string): void {
    const conversation = findConversation(conversationId)
    if (conversation && conversation.activeRunId === runId)
      conversation.activeRunId = null
  }

  function resyncRun(runId: string, lastSeq?: number): void {
    if (resyncingRuns.has(runId))
      return
    resyncingRuns.add(runId)
    void attachAndApply({
      runId,
      ...(lastSeq !== undefined
        ? { lastSeq }
        : {}),
    }).finally(() => resyncingRuns.delete(runId))
  }

  function applyEventToMessage(conversation: ScriptAiConversation, message: ScriptAiMessage, event: AiChatEvent): void {
    const state = runState.get(message.id)
    if (state && state.runId === event.runId) {
      if (event.seq <= state.seq)
        return
      if (event.seq > state.seq + 1) {
        resyncRun(event.runId, state.seq)
        return
      }
    }
    if (state && state.runId !== event.runId) {
      resyncRun(event.runId)
      return
    }
    runState.set(message.id, { runId: event.runId, seq: event.seq })

    switch (event.type) {
      case 'delta':
        message.content += event.text
        message.status = 'streaming'
        message.errorName = undefined
        message.errorKey = undefined
        message.retrying = undefined
        break
      case 'proposal':
        message.proposal = mapProposal(event.proposal)
        break
      case 'status':
        message.status = event.status
        message.retrying = undefined
        if (event.status !== 'streaming')
          clearActiveRun(conversation.id, event.runId)
        break
      case 'usage':
        message.usage = { ...event.usage }
        break
      case 'skill': {
        const calledSkills = message.context?.calledSkills ?? []
        const label = event.label ?? event.handle
        if (!calledSkills.some(skill => skill.handle.toLowerCase() === event.handle.toLowerCase())) {
          message.context = {
            ...(message.context ?? {}),
            calledSkills: [
              ...calledSkills,
              { handle: event.handle, label },
            ],
          }
        }
        break
      }
      case 'retry':
        message.status = 'streaming'
        message.retrying = {
          attempt: event.attempt,
          maxRetries: event.maxRetries,
        }
        break
      case 'error':
        message.status = 'error'
        message.errorName = event.name
        message.errorKey = scriptAiErrorKeyByName(event.name)
        message.retrying = undefined
        clearActiveRun(conversation.id, event.runId)
        break
      case 'done':
        if (message.status === 'streaming')
          message.status = 'done'
        message.retrying = undefined
        clearActiveRun(conversation.id, event.runId)
        message.updatedAt = new Date().toISOString()
        if (conversation.id === activeId.value)
          void syncAfterRun(conversation.id)
        break
      case 'compaction':
      case 'compacting':
        break
    }
  }

  async function syncAfterRun(conversationId: string): Promise<void> {
    try {
      await refreshConversation(conversationId)
    }
    catch {
      return
    }
    const conversation = findConversation(conversationId)
    if (conversation?.activeRunId)
      await attachAndApply({ conversationId })
  }

  function handleEvent(event: AiChatEvent): void {
    if (event.type === 'compacting') {
      compacting.value = event.active
      return
    }
    if (event.type === 'compaction') {
      const conversation = findConversation(event.conversationId)
      if (conversation)
        upsertCompaction(conversation, event.compaction)
      return
    }
    const existing = eventBuffers.get(event.messageId) ?? []
    const last = existing.at(-1)
    if (last && last.runId !== event.runId)
      existing.length = 0
    existing.push(event)
    if (existing.length > MAX_BUFFERED_EVENTS)
      existing.splice(0, existing.length - MAX_BUFFERED_EVENTS)
    eventBuffers.set(event.messageId, existing)

    const found = findMessageById(event.messageId)
    if (!found) {
      resyncRun(event.runId)
      return
    }
    applyEventToMessage(found.conversation, found.message, event)
  }

  async function attachAndApply(input: AiChatAttachInput): Promise<void> {
    let result: AiChatAttachResult | null
    try {
      result = await client.chat.attach(input)
    }
    catch {
      return
    }
    if (!result)
      return

    let found = findMessageById(result.messageId)
    if (!found) {
      try {
        await refreshConversation(result.conversationId)
      }
      catch {
        return
      }
      found = findMessageById(result.messageId)
    }
    if (!found)
      return

    const { conversation, message } = found
    const replay = result.replay
    const existing = runState.get(message.id)
    let appliedReplay = false
    if (
      replay
      && replay.length > 0
      && result.runId
      && input.lastSeq !== undefined
      && existing?.runId === result.runId
      && existing.seq === input.lastSeq
    ) {
      const sorted = [...replay]
        .filter(event => event.runId === result.runId && event.messageId === message.id)
        .sort((left, right) => left.seq - right.seq)
      let contiguous = sorted.length === replay.length && sorted.length > 0
      for (let index = 0; contiguous && index < sorted.length; index += 1) {
        const event = sorted[index]
        const expected = existing.seq + index + 1
        if (!event || event.seq !== expected)
          contiguous = false
      }
      if (contiguous) {
        for (const event of sorted)
          applyEventToMessage(conversation, message, event)
        appliedReplay = runState.get(message.id)?.seq === result.snapshot.seq
      }
    }
    if (appliedReplay) {
      if (result.snapshot.usage)
        message.usage = { ...result.snapshot.usage }
    }
    else {
      applySnapshotFields(message, result.snapshot)
    }
    if (result.runId) {
      runState.set(message.id, { runId: result.runId, seq: result.snapshot.seq })
      if (result.running) {
        conversation.activeRunId = result.runId
        const buffered = (eventBuffers.get(message.id) ?? [])
          .filter(event => event.runId === result.runId && event.seq > result.snapshot.seq)
          .sort((left, right) => left.seq - right.seq)
        for (const event of buffered)
          applyEventToMessage(conversation, message, event)
      }
      else {
        clearActiveRun(conversation.id, result.runId)
      }
    }
    else {
      runState.delete(message.id)
    }
    eventBuffers.delete(message.id)
  }

  async function loadConversations(): Promise<void> {
    let list: ScriptAiConversationDto[]
    try {
      list = await client.sessions.list(scriptId)
    }
    catch {
      return
    }
    if (!isLegacyChatMigrated(scriptId)) {
      const legacy = readLegacyScriptAiStore(scriptId)
      if (!legacy) {
        markLegacyChatMigrated(scriptId)
      }
      else {
        try {
          list = await client.sessions.importLegacy({ scriptId, conversations: legacy.conversations })
          markLegacyChatMigrated(scriptId)
        }
        catch {

        }
      }
    }
    conversations.value = list.map(mapConversation)
    const persistedActive = readActiveConversationId(scriptId)
    activeId.value = persistedActive && conversations.value.some(conversation => conversation.id === persistedActive)
      ? persistedActive
      : (conversations.value[0]?.id ?? null)
    if (activeId.value)
      writeActiveConversationId(scriptId, activeId.value)
    for (const conversation of [...conversations.value]) {
      if (conversation.activeRunId)
        void attachAndApply({ conversationId: conversation.id })
    }
  }

  onMounted(() => {
    unsubscribe = subscribeAiChatEvents(handleEvent)
    void loadConversations()
  })

  onScopeDispose(() => {
    unsubscribe?.()
    unsubscribe = null
  })

  async function startTurnFromSnapshots(
    text: string,
    skills: AiChatSkillRef[],
    refs: ScriptAiRef[],
    context: { sceneId: string, selectionBlockIds: string[] },
  ): Promise<ScriptAiSendResult> {
    sending.value = true
    try {
      const result = await client.chat.send({
        ...(activeId.value
          ? { conversationId: activeId.value }
          : {}),
        scriptId,
        sceneId: context.sceneId,
        text,
        skillRefs: skills,
        selectionBlockIds: [...context.selectionBlockIds],
        refs,
      })
      if (activeId.value !== result.conversationId) {
        activeId.value = result.conversationId
        writeActiveConversationId(scriptId, result.conversationId)
      }
      await refreshConversation(result.conversationId)
      await attachAndApply({ runId: result.runId })
      return { ok: true }
    }
    catch (error) {
      return {
        ok: false,
        reason: sendFailureReason(error),
      }
    }
    finally {
      sending.value = false
    }
  }

  async function send(payload: { text: string, skills: AiChatSkillRef[], refs: ScriptAiRef[] }): Promise<ScriptAiSendResult> {
    const text = payload.text.trim()
    const skills = payload.skills.map(skill => ({
      id: skill.id,
      ...(skill.args
        ? { args: skill.args }
        : {}),
    }))
    const refs = payload.refs.map(ref => ({ kind: ref.kind, id: ref.id }))
    if (text === '' && skills.length === 0 && refs.length === 0)
      return { ok: false, reason: 'empty' }
    if (compacting.value)
      return { ok: false, reason: 'busy' }

    try {
      await bridge.flush()
    }
    catch {
      return { ok: false, reason: 'flush-failed' }
    }
    const context = bridge.readContext()
    if (!context)
      return { ok: false, reason: 'no-editor' }
    if (!context.sceneId)
      return { ok: false, reason: 'no-scene' }

    if (streaming.value || sending.value) {
      const conversation = activeConversation.value
      if (!conversation)
        return { ok: false, reason: 'busy' }
      try {
        await client.chat.queue({
          conversationId: conversation.id,
          scriptId,
          sceneId: context.sceneId,
          text,
          skillRefs: skills,
          selectionBlockIds: [...context.selectionBlockIds],
          refs,
        })
        await refreshConversation(conversation.id)
        return { ok: true, queued: true }
      }
      catch (error) {
        return {
          ok: false,
          reason: sendFailureReason(error),
        }
      }
    }

    return startTurnFromSnapshots(text, skills, refs, { sceneId: context.sceneId, selectionBlockIds: context.selectionBlockIds })
  }

  async function cancelQueued(messageId: string): Promise<boolean> {
    const conversation = activeConversation.value
    if (!conversation)
      return false
    try {
      await client.chat.cancelQueued({ conversationId: conversation.id, messageId })
      await refreshConversation(conversation.id)
      return true
    }
    catch {
      return false
    }
  }

  async function sendQueued(): Promise<ScriptAiSendResult> {
    const conversation = activeConversation.value
    if (!conversation || streaming.value || sending.value)
      return { ok: false, reason: 'busy' }
    try {
      await bridge.flush()
    }
    catch {
      return { ok: false, reason: 'flush-failed' }
    }
    sending.value = true
    try {
      const result = await client.chat.drainQueue({ conversationId: conversation.id })
      await refreshConversation(conversation.id)
      if (result.runId)
        await attachAndApply({ runId: result.runId })
      return { ok: true }
    }
    catch (error) {
      return {
        ok: false,
        reason: sendFailureReason(error),
      }
    }
    finally {
      sending.value = false
    }
  }

  async function stop(): Promise<void> {
    const conversation = activeConversation.value
    if (!conversation)
      return
    try {
      await client.chat.stop({ conversationId: conversation.id })
    }
    catch {
      return
    }
    await attachAndApply({ conversationId: conversation.id })
  }

  function compactFailureReason(error: unknown): ScriptAiCompactFailure {
    const name = scriptAiErrorName(error)
    if (name === 'AI_CHAT_BUSY')
      return 'busy'
    if (name === 'AI_NOT_CONFIGURED')
      return 'not-configured'
    return 'failed'
  }

  async function compact(instructions = ''): Promise<ScriptAiCompactResult> {
    const conversation = activeConversation.value
    if (!conversation)
      return { ok: false, reason: 'empty' }
    if (streaming.value || sending.value || compacting.value)
      return { ok: false, reason: 'busy' }
    compacting.value = true
    try {
      const result = await client.chat.compact({
        conversationId: conversation.id,
        ...(instructions.trim() !== ''
          ? {
              instructions: instructions.trim(),
            }
          : {}),
      })
      if (result.compaction)
        upsertCompaction(conversation, result.compaction)
      await refreshConversation(conversation.id)
      return {
        ok: true,
        compacted: Boolean(result.compaction),
      }
    }
    catch (error) {
      return {
        ok: false,
        reason: compactFailureReason(error),
      }
    }
    finally {
      compacting.value = false
    }
  }

  function findProposal(messageId: string): ScriptAiProposal | undefined {
    return messages.value.find(message => message.id === messageId)?.proposal
  }

  function canRetry(message: ScriptAiMessage): boolean {
    if (streaming.value || sending.value || message.role !== 'assistant')
      return false
    if (messages.value.at(-1)?.id !== message.id)
      return false
    if (message.status === 'error' || message.status === 'aborted' || message.status === 'interrupted')
      return true
    return message.status === 'done' && message.proposal?.status === 'stale'
  }

  function canContinue(message: ScriptAiMessage): boolean {
    if (streaming.value || sending.value || message.role !== 'assistant')
      return false
    if (messages.value.at(-1)?.id !== message.id)
      return false
    if (message.status !== 'error' && message.status !== 'aborted' && message.status !== 'interrupted')
      return false
    if (message.proposal?.status === 'pending')
      return false
    return message.content.trim() !== ''
  }

  async function retry(messageId: string, mode: ScriptAiRetryMode = 'regenerate'): Promise<ScriptAiSendResult> {
    const conversation = activeConversation.value
    const target = conversation?.messages.find(message => message.id === messageId)
    if (!conversation || !target || !canRetry(target))
      return { ok: false, reason: 'failed' }

    sending.value = true
    try {
      const result = await client.chat.retry({ conversationId: conversation.id, messageId, mode })
      const existingRun = runState.get(messageId)
      if (!existingRun || existingRun.runId !== result.runId)
        runState.set(messageId, { runId: result.runId, seq: 0 })
      eventBuffers.delete(messageId)
      if (mode === 'regenerate') {
        target.content = ''
        target.proposal = undefined
      }
      target.status = 'streaming'
      target.errorName = undefined
      target.errorKey = undefined
      target.usage = undefined
      target.retrying = undefined
      await refreshConversation(conversation.id)
      await attachAndApply({ runId: result.runId })
      return { ok: true }
    }
    catch (error) {
      return {
        ok: false,
        reason: sendFailureReason(error),
      }
    }
    finally {
      sending.value = false
    }
  }

  async function applyProposal(messageId: string): Promise<ScriptAiApplyResult> {
    const proposal = findProposal(messageId)
    if (!proposal || proposal.status !== 'pending')
      return { ok: false, reason: 'empty' }
    if (deciding)
      return { ok: false, reason: 'busy' }

    deciding = true
    try {
      await bridge.flush()
      if (bridge.readContext()?.sceneId !== proposal.sceneId)
        return { ok: false, reason: 'wrong-scene' }

      const result = await client.edits.apply(scriptId, proposal.id)
      bridge.replaceSceneBlocks(result.scene.blocks)
      proposal.status = 'applied'
      proposal.applyId = result.edit.id
      return { ok: true }
    }
    catch (error) {
      const name = scriptAiErrorName(error)
      if (name === 'SCRIPT_AI_EDIT_STALE' || name === 'SCRIPT_AI_EDIT_DECIDED') {
        proposal.status = 'stale'
        return { ok: false, reason: 'stale' }
      }
      return { ok: false, reason: 'failed' }
    }
    finally {
      deciding = false
    }
  }

  async function undoProposal(messageId: string): Promise<ScriptAiUndoResult> {
    const proposal = findProposal(messageId)
    if (!proposal?.applyId || deciding) {
      return {
        ok: false,
        reason: deciding ? 'busy' : 'empty',
      }
    }
    if (bridge.readContext()?.sceneId !== proposal.sceneId)
      return { ok: false, reason: 'wrong-scene' }

    deciding = true
    try {
      await bridge.flush()
      if (bridge.readContext()?.sceneId !== proposal.sceneId)
        return { ok: false, reason: 'wrong-scene' }
      const result = await client.edits.revert(scriptId, proposal.applyId)
      bridge.replaceSceneBlocks(result.scene.blocks)
      proposal.status = 'undone'
      proposal.applyId = undefined
      return { ok: true }
    }
    catch (error) {
      const name = scriptAiErrorName(error)
      if (name === 'SCRIPT_AI_EDIT_STALE')
        return { ok: false, reason: 'stale' }
      return { ok: false, reason: 'failed' }
    }
    finally {
      deciding = false
    }
  }

  function dismissProposal(messageId: string): void {
    const proposal = findProposal(messageId)
    if (!proposal || proposal.status !== 'pending')
      return
    proposal.status = 'dismissed'
    void client.edits.discard(scriptId, proposal.id).catch(() => {})
  }

  async function startConversation(): Promise<void> {
    const active = activeConversation.value
    if (active && active.messages.length === 0)
      return
    try {
      const dto = await client.sessions.create(scriptId, '')
      upsertConversation(dto)
      activeId.value = dto.id
      writeActiveConversationId(scriptId, dto.id)
    }
    catch {

    }
  }

  function selectConversation(id: string): void {
    if (activeId.value === id)
      return
    activeId.value = id
    writeActiveConversationId(scriptId, id)
    const conversation = findConversation(id)
    if (conversation?.activeRunId)
      void attachAndApply({ conversationId: id })
  }

  async function renameConversation(id: string, title: string): Promise<void> {
    const conversation = findConversation(id)
    const next = title.trim().slice(0, AI_CONVERSATION_TITLE_MAX_LENGTH)
    if (!conversation || next === '')
      return
    const previous = conversation.title
    conversation.title = next
    try {
      const dto = await client.sessions.rename(id, next)
      conversation.updatedAt = dto.updatedAt
    }
    catch {
      conversation.title = previous
    }
  }

  async function deleteConversation(id: string): Promise<void> {
    try {
      await client.sessions.remove(id)
    }
    catch {
      return
    }
    const removed = findConversation(id)
    if (removed) {
      for (const message of removed.messages) {
        runState.delete(message.id)
        eventBuffers.delete(message.id)
      }
    }
    conversations.value = conversations.value.filter(conversation => conversation.id !== id)
    if (activeId.value === id) {
      activeId.value = conversations.value[0]?.id ?? null
      writeActiveConversationId(scriptId, activeId.value)
    }
  }

  return {
    conversations,
    activeConversation,
    messages,
    streaming,
    compacting,
    queued,
    sceneScope,
    send,
    stop,
    compact,
    retry,
    canRetry,
    canContinue,
    applyProposal,
    undoProposal,
    dismissProposal,
    cancelQueued,
    sendQueued,
    startConversation,
    selectConversation,
    renameConversation,
    deleteConversation,
  }
}
