/**
 * Right-rail AI chat state projected from the main-process session engine: conversations, messages,
 * streaming run events, queue, stop / retry and proposal actions.
 *
 * History lives in SQLite and runs outlive this component. The view loads conversations once, then
 * keeps every message aligned through `attach` snapshots plus `seq`-ordered events; leaving the
 * writing page no longer aborts a reply, and remounting restores it from the snapshot.
 */

import type { AiSkill } from '@renderer/composables/useScriptAiSkills'
import type {
  ScriptAiApplyResult,
  ScriptAiBridge,
  ScriptAiConversation,
  ScriptAiMessage,
  ScriptAiProposal,
  ScriptAiQueuedMessage,
  ScriptAiSendFailure,
} from '@renderer/types/script-ai'
import type {
  AiChatAttachInput,
  AiChatAttachResult,
  AiChatEvent,
  AiChatSnapshot,
  ScriptAiConversationDto,
  ScriptAiMessageDto,
  ScriptAiProposalDto,
  ScriptAiSkillSnapshot,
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
import { uuid7 } from '@shared/utils/uuid7'
import { computed, onMounted, onScopeDispose, ref } from 'vue'

export interface ScriptAiChatOptions {
  scriptId: string
  bridge: ScriptAiBridge
}

type ScriptAiSendResult = { ok: true, queued?: boolean } | { ok: false, reason: ScriptAiSendFailure }

const MAX_BUFFERED_EVENTS = 2000

function toSkillSnapshots(skills: AiSkill[]): ScriptAiSkillSnapshot[] {
  return skills.map(skill => ({
    id: skill.id,
    label: skill.label,
    handle: skill.handle,
    prompt: skill.prompt,
  }))
}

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

function mapConversation(dto: ScriptAiConversationDto): ScriptAiConversation {
  return {
    id: dto.id,
    scriptId: dto.scriptId,
    title: dto.title,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    messages: dto.messages.map(mapMessage),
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
  message.updatedAt = new Date().toISOString()
}

export function useScriptAiChat(options: ScriptAiChatOptions) {
  const { scriptId, bridge } = options
  const client = createScriptAiClient()

  const conversations = ref<ScriptAiConversation[]>([])
  const activeId = ref<string | null>(null)
  const queued = ref<ScriptAiQueuedMessage[]>([])
  const sending = ref(false)

  const activeConversation = computed<ScriptAiConversation | null>(
    () => conversations.value.find(conversation => conversation.id === activeId.value) ?? null,
  )
  const messages = computed<ScriptAiMessage[]>(() => activeConversation.value?.messages ?? [])
  const streaming = computed(() =>
    sending.value || messages.value.some(message => message.status === 'streaming'),
  )
  const sceneScope = bridge.scope

  const runState = new Map<string, { runId: string, seq: number }>()
  const eventBuffers = new Map<string, AiChatEvent[]>()
  const resyncingRuns = new Set<string>()
  let unsubscribe: (() => void) | null = null
  let deciding = false
  let draining = false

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

  async function refreshConversation(conversationId: string): Promise<void> {
    const dto = await client.sessions.get(conversationId)
    upsertConversation(dto)
  }

  function clearActiveRun(conversationId: string, runId: string): void {
    const conversation = findConversation(conversationId)
    if (conversation && conversation.activeRunId === runId)
      conversation.activeRunId = null
  }

  function applyEventToMessage(conversation: ScriptAiConversation, message: ScriptAiMessage, event: AiChatEvent): void {
    const state = runState.get(message.id)
    if (state && state.runId === event.runId) {
      if (event.seq <= state.seq)
        return
      if (event.seq > state.seq + 1) {
        if (!resyncingRuns.has(event.runId)) {
          resyncingRuns.add(event.runId)
          void attachAndApply({ runId: event.runId }).finally(() => resyncingRuns.delete(event.runId))
        }
        return
      }
    }
    if (state && state.runId !== event.runId) {
      message.content = ''
      message.proposal = undefined
      message.errorName = undefined
      message.errorKey = undefined
      message.status = 'streaming'
    }
    runState.set(message.id, { runId: event.runId, seq: event.seq })

    switch (event.type) {
      case 'delta':
        message.content += event.text
        message.status = 'streaming'
        message.errorName = undefined
        message.errorKey = undefined
        break
      case 'proposal':
        message.proposal = mapProposal(event.proposal)
        break
      case 'status':
        message.status = event.status
        if (event.status !== 'streaming')
          clearActiveRun(conversation.id, event.runId)
        break
      case 'usage':
        message.usage = { ...event.usage }
        break
      case 'error':
        message.status = 'error'
        message.errorName = event.name
        message.errorKey = scriptAiErrorKeyByName(event.name)
        clearActiveRun(conversation.id, event.runId)
        break
      case 'done':
        if (message.status === 'streaming')
          message.status = 'done'
        clearActiveRun(conversation.id, event.runId)
        message.updatedAt = new Date().toISOString()
        if (conversation.id === activeId.value)
          void drainQueue()
        break
    }
  }

  function handleEvent(event: AiChatEvent): void {
    const existing = eventBuffers.get(event.messageId) ?? []
    const last = existing.at(-1)
    if (last && last.runId !== event.runId)
      existing.length = 0
    existing.push(event)
    if (existing.length > MAX_BUFFERED_EVENTS)
      existing.splice(0, existing.length - MAX_BUFFERED_EVENTS)
    eventBuffers.set(event.messageId, existing)

    const found = findMessageById(event.messageId)
    if (!found)
      return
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
    applySnapshotFields(message, result.snapshot)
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
    if (result.conversationId === activeId.value)
      void drainQueue()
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
    skills: ScriptAiSkillSnapshot[],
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
        refs: [],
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
        reason: scriptAiErrorName(error) === 'AI_CHAT_BUSY'
          ? 'busy'
          : 'failed',
      }
    }
    finally {
      sending.value = false
      void drainQueue()
    }
  }

  async function send(payload: { text: string, skills: AiSkill[] }): Promise<ScriptAiSendResult> {
    const text = payload.text.trim()
    const skills = toSkillSnapshots(payload.skills)
    if (text === '' && skills.length === 0)
      return { ok: false, reason: 'empty' }

    if (streaming.value || sending.value) {
      queued.value.push({
        id: uuid7(),
        text,
        skills,
      })
      return { ok: true, queued: true }
    }

    const context = bridge.readContext()
    if (!context)
      return { ok: false, reason: 'no-editor' }
    if (!context.sceneId)
      return { ok: false, reason: 'no-scene' }
    return startTurnFromSnapshots(text, skills, { sceneId: context.sceneId, selectionBlockIds: context.selectionBlockIds })
  }

  async function drainQueue(): Promise<void> {
    if (draining)
      return
    draining = true
    try {
      while (queued.value.length > 0 && !streaming.value && !sending.value) {
        const next = queued.value[0]
        if (!next)
          break
        queued.value.shift()
        const context = bridge.readContext()
        if (!context?.sceneId)
          continue
        await startTurnFromSnapshots(next.text, next.skills, {
          sceneId: context.sceneId,
          selectionBlockIds: context.selectionBlockIds,
        })
        break
      }
    }
    finally {
      draining = false
    }
  }

  function cancelQueued(id: string): void {
    queued.value = queued.value.filter(item => item.id !== id)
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

  function findProposal(messageId: string): ScriptAiProposal | undefined {
    return activeConversation.value?.messages.find(message => message.id === messageId)?.proposal
  }

  function canRetry(message: ScriptAiMessage): boolean {
    if (streaming.value || sending.value || message.role !== 'assistant')
      return false
    if (message.status !== 'error' && message.status !== 'aborted' && message.status !== 'interrupted')
      return false
    return messages.value.at(-1)?.id === message.id
  }

  async function retry(messageId: string): Promise<boolean> {
    const conversation = activeConversation.value
    const target = conversation?.messages.find(message => message.id === messageId)
    if (!conversation || !target || !canRetry(target))
      return false

    sending.value = true
    try {
      const result = await client.chat.retry({ conversationId: conversation.id, messageId })
      runState.delete(messageId)
      eventBuffers.delete(messageId)
      await refreshConversation(conversation.id)
      await attachAndApply({ runId: result.runId })
      return true
    }
    catch {
      return false
    }
    finally {
      sending.value = false
      void drainQueue()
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

  async function undoProposal(messageId: string): Promise<boolean> {
    const proposal = findProposal(messageId)
    if (!proposal?.applyId || deciding)
      return false
    if (bridge.readContext()?.sceneId !== proposal.sceneId)
      return false

    deciding = true
    try {
      await bridge.flush()
      if (bridge.readContext()?.sceneId !== proposal.sceneId)
        return false
      const result = await client.edits.revert(scriptId, proposal.applyId)
      bridge.replaceSceneBlocks(result.scene.blocks)
      proposal.status = 'undone'
      proposal.applyId = undefined
      return true
    }
    catch {
      return false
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
    queued.value = []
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
    queued.value = []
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
      queued.value = []
      activeId.value = conversations.value[0]?.id ?? null
      writeActiveConversationId(scriptId, activeId.value)
    }
  }

  return {
    conversations,
    activeConversation,
    messages,
    streaming,
    queued,
    sceneScope,
    send,
    stop,
    retry,
    canRetry,
    applyProposal,
    undoProposal,
    dismissProposal,
    cancelQueued,
    startConversation,
    selectConversation,
    renameConversation,
    deleteConversation,
  }
}
