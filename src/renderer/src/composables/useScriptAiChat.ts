/**
 * State of the right-rail AI chat: conversations, messages, streaming run, queue, stop / retry and
 * proposal actions.
 *
 * History lives in localStorage per script; replies stream from the main process through the
 * transport, and proposals are persisted by main, so this file never touches a model or the scene
 * body directly. Every run carries a token: switching conversations or stopping bumps it, and a
 * stale loop can no longer write into the message it streamed into.
 */

import type { AiSkill } from '@renderer/composables/useScriptAiSkills'
import type {
  ScriptAiApplyResult,
  ScriptAiBridge,
  ScriptAiConversation,
  ScriptAiMessage,
  ScriptAiProposal,
  ScriptAiProposalDraft,
  ScriptAiQueuedMessage,
  ScriptAiRequest,
  ScriptAiSceneContext,
  ScriptAiSendFailure,
  ScriptAiSkillSnapshot,
  ScriptAiStore,
  ScriptAiStreamEvent,
} from '@renderer/types/script-ai'
import { createScriptAiTransport, isScriptAiAbortError, isScriptAiErrorNamed, scriptAiErrorKey } from '@renderer/utils/ai-chat-transport'
import { createScriptAiEditsClient } from '@renderer/utils/script-ai-api'
import {
  emptyScriptAiStore,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGES_PER_CONVERSATION,
  MAX_TITLE_CHARS,
  readScriptAiStore,
  writeScriptAiStore,
} from '@renderer/utils/script-ai-storage'
import { uuid7 } from '@shared/utils/uuid7'
import { computed, onMounted, onScopeDispose, ref } from 'vue'

const HISTORY_LIMIT = 20
const PERSIST_DELAY_MS = 250

export interface ScriptAiChatOptions {
  scriptId: string
  bridge: ScriptAiBridge
}

type ScriptAiSendResult = { ok: true, queued?: boolean } | { ok: false, reason: ScriptAiSendFailure }

function toSkillSnapshots(skills: AiSkill[]): ScriptAiSkillSnapshot[] {
  return skills.map(skill => ({
    id: skill.id,
    label: skill.label,
    handle: skill.handle,
    prompt: skill.prompt,
  }))
}

function createUserMessage(text: string, skills: ScriptAiSkillSnapshot[]): ScriptAiMessage {
  const message: ScriptAiMessage = {
    id: uuid7(),
    role: 'user',
    content: text,
    createdAt: Date.now(),
    status: 'done',
  }
  if (skills.length > 0)
    message.skills = skills
  return message
}

function createAssistantMessage(replyTo: string): ScriptAiMessage {
  return {
    id: uuid7(),
    role: 'assistant',
    content: '',
    createdAt: Date.now(),
    status: 'streaming',
    replyTo,
  }
}

export function useScriptAiChat(options: ScriptAiChatOptions) {
  const { scriptId, bridge } = options
  const transport = createScriptAiTransport()
  const edits = createScriptAiEditsClient()

  const store = ref<ScriptAiStore>(emptyScriptAiStore())
  const streamingId = ref<string | null>(null)
  const queued = ref<ScriptAiQueuedMessage[]>([])

  const conversations = computed(() => store.value.conversations)
  const activeConversation = computed<ScriptAiConversation | null>(
    () => conversations.value.find(conversation => conversation.id === store.value.activeId) ?? null,
  )
  const messages = computed<ScriptAiMessage[]>(() => activeConversation.value?.messages ?? [])
  const streaming = computed(() => streamingId.value !== null)
  const sceneScope = bridge.scope

  let controller: AbortController | null = null
  let runSeq = 0
  let preparing = false
  let deciding = false
  let draining = false
  let persistTimer: ReturnType<typeof setTimeout> | null = null

  function schedulePersist(): void {
    if (persistTimer)
      clearTimeout(persistTimer)
    persistTimer = setTimeout(() => {
      persistTimer = null
      writeScriptAiStore(scriptId, store.value)
    }, PERSIST_DELAY_MS)
  }

  function flushPersist(): void {
    if (persistTimer) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
    writeScriptAiStore(scriptId, store.value)
  }

  onMounted(() => {
    store.value = readScriptAiStore(scriptId)
  })

  onScopeDispose(() => {
    abortRun()
    queued.value = []
    flushPersist()
  })

  function pushMessage(conversation: ScriptAiConversation, message: ScriptAiMessage): ScriptAiMessage {
    conversation.messages.push(message)
    if (conversation.messages.length > MAX_MESSAGES_PER_CONVERSATION)
      conversation.messages.splice(0, conversation.messages.length - MAX_MESSAGES_PER_CONVERSATION)
    conversation.updatedAt = Date.now()
    return conversation.messages[conversation.messages.length - 1] as ScriptAiMessage
  }

  function createConversation(sceneId: string | null, title: string): ScriptAiConversation {
    const now = Date.now()
    const conversation: ScriptAiConversation = {
      id: uuid7(),
      title: title.slice(0, MAX_TITLE_CHARS),
      sceneId,
      createdAt: now,
      updatedAt: now,
      messages: [],
    }
    store.value.conversations = [conversation, ...store.value.conversations]
    store.value.activeId = conversation.id
    return conversation
  }

  function ensureConversation(context: ScriptAiSceneContext | null, seed: string): ScriptAiConversation {
    const active = activeConversation.value
    if (!active)
      return createConversation(context?.sceneId ?? null, seed)
    if (active.title === '')
      active.title = seed
    return active
  }

  function buildRequest(
    conversation: ScriptAiConversation,
    userMessage: ScriptAiMessage,
    sceneId: string,
    context: ScriptAiSceneContext,
  ): ScriptAiRequest {
    const index = conversation.messages.findIndex(message => message.id === userMessage.id)
    const history: Array<{ role: ScriptAiMessage['role'], content: string }> = []
    for (const message of conversation.messages.slice(0, index + 1)) {
      const content = message.content.trim() || message.skills?.map(skill => skill.label).join(' / ') || ''
      if (content !== '')
        history.push({ role: message.role, content })
    }

    return {
      scriptId,
      sceneId,
      messages: history.slice(-HISTORY_LIMIT),
      skills: userMessage.skills ?? [],
      selectionBlockIds: [...context.selectionBlockIds],
    }
  }

  function createProposal(draft: ScriptAiProposalDraft, context: ScriptAiSceneContext): ScriptAiProposal {
    return {
      id: draft.id,
      mode: draft.mode,
      blocks: draft.blocks.map(block => ({ ...block })),
      targetBlockIds: [...draft.targetBlockIds],
      sceneId: context.sceneId,
      status: 'pending',
    }
  }

  function applyEvent(
    target: ScriptAiMessage,
    event: ScriptAiStreamEvent,
    context: ScriptAiSceneContext,
  ): void {
    if (event.type === 'delta') {
      if (target.content.length < MAX_MESSAGE_CHARS)
        target.content += event.text
      return
    }
    if (event.type === 'proposal')
      target.proposal = createProposal(event.proposal, context)
  }

  async function run(
    conversation: ScriptAiConversation,
    userMessage: ScriptAiMessage,
    sceneId: string,
    context: ScriptAiSceneContext,
    target?: ScriptAiMessage,
  ): Promise<void> {
    const assistant = target ?? pushMessage(conversation, createAssistantMessage(userMessage.id))

    const token = ++runSeq
    const localController = new AbortController()
    controller = localController
    streamingId.value = assistant.id
    const request = buildRequest(conversation, userMessage, sceneId, context)

    try {
      for await (const event of transport.stream(request, localController.signal)) {
        if (token !== runSeq)
          return
        applyEvent(assistant, event, context)
      }
      if (token === runSeq)
        assistant.status = 'done'
    }
    catch (error) {
      if (isScriptAiAbortError(error)) {
        if (token === runSeq && assistant.status === 'streaming')
          assistant.status = 'aborted'
      }
      else if (token === runSeq) {
        assistant.status = 'error'
        assistant.errorKey = scriptAiErrorKey(error)
      }
    }
    finally {
      if (token === runSeq) {
        streamingId.value = null
        controller = null
        conversation.updatedAt = Date.now()
        schedulePersist()
        void drainQueue()
      }
    }
  }

  async function startTurn(text: string, skills: ScriptAiSkillSnapshot[]): Promise<ScriptAiSendResult> {
    preparing = true
    try {
      await bridge.flush()
    }
    finally {
      preparing = false
    }

    const context = bridge.readContext()
    if (!context)
      return { ok: false, reason: 'no-editor' }
    if (!context.sceneId)
      return { ok: false, reason: 'no-scene' }

    const conversation = ensureConversation(context, text.slice(0, 20) || skills[0]?.label || '')
    const stored = pushMessage(conversation, createUserMessage(text, skills))
    schedulePersist()
    void run(conversation, stored, context.sceneId, context)
    return { ok: true }
  }

  async function send(payload: { text: string, skills: AiSkill[] }): Promise<ScriptAiSendResult> {
    const text = payload.text.trim()
    const skills = toSkillSnapshots(payload.skills)
    if (text === '' && skills.length === 0)
      return { ok: false, reason: 'empty' }

    if (streaming.value || preparing) {
      queued.value.push({
        id: uuid7(),
        text,
        skills,
      })
      return { ok: true, queued: true }
    }

    return startTurn(text, skills)
  }

  async function drainQueue(): Promise<void> {
    if (draining)
      return
    draining = true
    try {
      while (queued.value.length > 0 && !streaming.value && !preparing) {
        const next = queued.value[0]
        if (!next)
          break
        preparing = true
        try {
          await bridge.flush()
        }
        finally {
          preparing = false
        }
        if (streaming.value || preparing)
          return
        if (queued.value[0]?.id !== next.id)
          continue
        const context = bridge.readContext()
        if (!context?.sceneId) {
          queued.value.shift()
          continue
        }
        queued.value.shift()
        const conversation = ensureConversation(context, next.text.slice(0, 20) || next.skills[0]?.label || '')
        const stored = pushMessage(conversation, createUserMessage(next.text, next.skills))
        schedulePersist()
        void run(conversation, stored, context.sceneId, context)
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

  function abortRun(): void {
    runSeq += 1
    controller?.abort()
    controller = null

    const id = streamingId.value
    streamingId.value = null
    if (!id)
      return
    const message = messages.value.find(item => item.id === id)
    if (message?.status === 'streaming')
      message.status = 'aborted'
    schedulePersist()
  }

  function stop(): void {
    abortRun()
    if (queued.value.length > 0)
      void drainQueue()
  }

  function resetConversationRun(): void {
    abortRun()
    queued.value = []
  }

  function findProposal(messageId: string): ScriptAiProposal | undefined {
    return activeConversation.value?.messages.find(message => message.id === messageId)?.proposal
  }

  function canRetry(message: ScriptAiMessage): boolean {
    if (streaming.value || message.role !== 'assistant')
      return false
    if (message.status !== 'error' && message.status !== 'aborted')
      return false
    return messages.value.at(-1)?.id === message.id
  }

  async function retry(messageId: string): Promise<boolean> {
    const conversation = activeConversation.value
    const target = conversation?.messages.find(message => message.id === messageId)
    if (!conversation || !target || !canRetry(target) || preparing)
      return false

    const userMessage = conversation.messages.find(message => message.id === target.replyTo)
    if (!userMessage)
      return false

    preparing = true
    try {
      await bridge.flush()
    }
    finally {
      preparing = false
    }

    const context = bridge.readContext()
    if (!context?.sceneId)
      return false

    target.content = ''
    target.errorKey = undefined
    target.proposal = undefined
    target.status = 'streaming'
    target.createdAt = Date.now()
    void run(conversation, userMessage, context.sceneId, context, target)
    return true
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

      const result = await edits.apply(scriptId, proposal.id)
      bridge.replaceSceneBlocks(result.scene.blocks)
      proposal.status = 'applied'
      proposal.applyId = result.edit.id
      schedulePersist()
      return { ok: true }
    }
    catch (error) {
      if (isScriptAiErrorNamed(error, 'SCRIPT_AI_EDIT_STALE') || isScriptAiErrorNamed(error, 'SCRIPT_AI_EDIT_DECIDED')) {
        proposal.status = 'stale'
        schedulePersist()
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
      const result = await edits.revert(scriptId, proposal.applyId)
      bridge.replaceSceneBlocks(result.scene.blocks)
      proposal.status = 'undone'
      proposal.applyId = undefined
      schedulePersist()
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
    schedulePersist()
    void edits.discard(scriptId, proposal.id).catch(() => {})
  }

  function startConversation(): void {
    resetConversationRun()
    store.value.conversations = store.value.conversations.filter(conversation => conversation.messages.length > 0)
    createConversation(sceneScope.value.sceneId, '')
    schedulePersist()
  }

  function selectConversation(id: string): void {
    if (store.value.activeId === id)
      return
    resetConversationRun()
    store.value.activeId = id
    schedulePersist()
  }

  function renameConversation(id: string, title: string): void {
    const conversation = store.value.conversations.find(item => item.id === id)
    const next = title.trim().slice(0, MAX_TITLE_CHARS)
    if (!conversation || next === '')
      return
    conversation.title = next
    conversation.updatedAt = Date.now()
    schedulePersist()
  }

  function deleteConversation(id: string): void {
    if (store.value.activeId === id)
      resetConversationRun()
    store.value.conversations = store.value.conversations.filter(conversation => conversation.id !== id)
    if (store.value.activeId === id)
      store.value.activeId = store.value.conversations[0]?.id ?? null
    schedulePersist()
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
