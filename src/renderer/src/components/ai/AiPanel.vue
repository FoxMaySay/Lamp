<script setup lang="ts">
/**
 * AI chat in the right rail of the write page: conversation history, streamed replies, queued
 * drafts and block proposals.
 *
 * The panel owns no script state: the scene context and write-back go through the bridge the
 * workbench shell provides, so what the assistant reads and writes is what is on screen. Replies
 * stream from the main process; proposals are stored and applied by main, never by this component.
 */

import type { AiSkill } from '@renderer/composables/useScriptAiSkills'
import type { ScriptAiBridge, ScriptAiCompaction, ScriptAiSendFailure } from '@renderer/types/script-ai'
import type { AiChatSkillRef, ScriptAiRef } from '@shared/types'
import AiCompactionDivider from '@renderer/components/ai/AiCompactionDivider.vue'
import AiComposer from '@renderer/components/ai/AiComposer.vue'
import AiConversationDialog from '@renderer/components/ai/AiConversationDialog.vue'
import AiMessageBubble from '@renderer/components/ai/AiMessageBubble.vue'
import AiSkillsDialog from '@renderer/components/ai/AiSkillsDialog.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import { useAiConfig } from '@renderer/composables/useAiConfig'
import { useScriptAiChat } from '@renderer/composables/useScriptAiChat'
import { useScriptAiSkills } from '@renderer/composables/useScriptAiSkills'
import { useToast } from '@renderer/composables/useToast'
import { formatCompactTokens } from '@renderer/lib/format'
import { History, Loader2, Plus, Sparkles, WandSparkles } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const props = defineProps<{
  scriptId: string
  bridge: ScriptAiBridge
}>()

const { pinnedSkills, refresh: refreshSkills } = useScriptAiSkills()
const { config: aiConfig, loading: aiConfigLoading, loadFailed: aiConfigLoadFailed, load: loadAiConfig } = useAiConfig()
const { t } = useI18n()
const toast = useToast()
const router = useRouter()

onMounted(() => {
  void refreshSkills().catch(() => {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.skillsLoadFailed'),
    })
  })
  void loadAiConfig()
})

const aiNotConfigured = computed(() => {
  const current = aiConfig.value
  if (!current || aiConfigLoading.value || aiConfigLoadFailed.value)
    return false
  return !current.baseUrl.trim() || !current.apiKey.trim() || !current.model.trim()
})

const {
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
} = useScriptAiChat({ scriptId: props.scriptId, bridge: props.bridge })

const skillsOpen = ref(false)
const conversationsOpen = ref(false)

const composer = ref<{ insertSkill: (skill: AiSkill) => void, clear: () => void } | null>(null)

const viewport = ref<HTMLElement | null>(null)
let stickToBottom = true

const sceneLabel = computed(() => sceneScope.value.sceneTitle || t('script.editor.ai.draftScene'))

const items = computed(() => messages.value.map((message, index, all) => {
  const sameRoleAbove = all[index - 1]?.role === message.role
  return {
    message,
    spacingClass: index === 0
      ? ''
      : sameRoleAbove ? 'mt-2' : 'mt-4',
  }
}))

const compactionsByMessage = computed(() => {
  const map = new Map<string, ScriptAiCompaction[]>()
  for (const compaction of activeConversation.value?.compactions ?? []) {
    const list = map.get(compaction.throughMessageId) ?? []
    list.push(compaction)
    map.set(compaction.throughMessageId, list)
  }
  return map
})

const contextUsage = computed(() => {
  const recent = [...messages.value].reverse()
  const latestMessage = recent[0]
  const tokens = recent.find(message => message.context?.tokens)?.context?.tokens
  if (!tokens || tokens.window <= 0)
    return null
  let total = tokens.total
  const latestCompaction = [
    ...(activeConversation.value?.compactions ?? []),
  ].at(-1)
  if (latestCompaction && latestMessage && latestCompaction.createdAt >= latestMessage.updatedAt)
    total = Math.max(0, total - (latestCompaction.tokensBefore - latestCompaction.tokensAfter))
  const percent = Math.min(100, Math.round((total / tokens.window) * 100))
  const usage = recent.find(message => message.usage)?.usage
  const prompt = usage?.promptTokens ?? ((usage?.inputTokens ?? 0) + (usage?.cachedTokens ?? 0) + (usage?.cacheCreationTokens ?? 0))
  const cachePercent = usage?.cachedTokens && prompt > 0
    ? Math.min(100, Math.round((usage.cachedTokens / prompt) * 100))
    : null
  return {
    percent,
    total,
    window: tokens.window,
    cachePercent,
  }
})

const hasUsageRow = computed(() => Boolean(contextUsage.value && messages.value.length > 0))

const tailSignature = computed(() => {
  const last = messages.value.at(-1)
  return [
    messages.value.length,
    last?.content.length ?? 0,
    last?.status ?? '',
    last?.proposal?.status ?? '',
  ].join(':')
})

function scrollToLatest(): void {
  const element = viewport.value
  if (element)
    element.scrollTop = element.scrollHeight
}

function onScroll(): void {
  const element = viewport.value
  if (!element)
    return
  stickToBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 48
}

watch(tailSignature, async () => {
  if (!stickToBottom)
    return
  await nextTick()
  scrollToLatest()
})

watch(() => activeConversation.value?.id, async () => {
  stickToBottom = true
  await nextTick()
  scrollToLatest()
})

const SEND_FAILURE_KEYS: Record<ScriptAiSendFailure, string> = {
  'empty': 'script.editor.ai.errorMessage',
  'busy': 'script.editor.ai.errorBusy',
  'no-editor': 'script.editor.ai.errorNoEditor',
  'no-scene': 'script.editor.ai.errorNoScene',
  'scene-missing': 'script.editor.ai.errorSceneMissing',
  'not-configured': 'script.editor.ai.errorNotConfigured',
  'too-long': 'script.editor.ai.errorTooLong',
  'session-missing': 'script.editor.ai.errorSessionMissing',
  'invalid': 'script.editor.ai.errorRequestInvalid',
  'skill-too-long': 'script.editor.ai.errorSkillTooLong',
  'skill-missing': 'script.editor.ai.errorSkillMissing',
  'flush-failed': 'script.editor.ai.errorFlushFailed',
  'failed': 'script.editor.ai.errorMessage',
}

function showSendFailure(reason: ScriptAiSendFailure): void {
  if (reason === 'not-configured')
    void loadAiConfig()
  toast.show({
    tone: 'error',
    title: t(SEND_FAILURE_KEYS[reason]),
  })
}

function goConfigureAi(): void {
  void router.push({
    name: 'settings',
    query: { section: 'ai' },
  })
}

async function handleCompact(instructions: string): Promise<void> {
  const result = await compact(instructions)
  if (result.ok) {
    composer.value?.clear()
    toast.show({
      tone: 'success',
      title: result.compacted
        ? t('script.editor.ai.compactDone')
        : t('script.editor.ai.compactNothing'),
    })
    return
  }
  if (result.reason === 'not-configured')
    void loadAiConfig()
  if (result.reason === 'empty') {
    toast.show({
      tone: 'info',
      title: t('script.editor.ai.compactNothing'),
    })
    return
  }
  toast.show({
    tone: 'error',
    title: result.reason === 'busy'
      ? t('script.editor.ai.compactBusy')
      : result.reason === 'not-configured'
        ? t('script.editor.ai.errorNotConfigured')
        : t('script.editor.ai.compactFailed'),
  })
}

async function handleSend(payload: { text: string, skills: AiChatSkillRef[], refs: ScriptAiRef[] }): Promise<void> {
  const trimmed = payload.text.trim()
  const compactPrefix = trimmed === '/compact' || trimmed.startsWith('/compact ')
  if (compactPrefix && payload.skills.length === 0 && payload.refs.length === 0) {
    await handleCompact(trimmed.slice('/compact'.length).trim())
    return
  }
  const result = await send(payload)
  if (result.ok) {
    composer.value?.clear()
    stickToBottom = true
    return
  }
  showSendFailure(result.reason)
}

async function handleRetry(messageId: string): Promise<void> {
  const result = await retry(messageId, 'regenerate')
  if (!result.ok)
    showSendFailure(result.reason)
}

async function handleContinue(messageId: string): Promise<void> {
  const result = await retry(messageId, 'continue')
  if (!result.ok)
    showSendFailure(result.reason)
}

async function handleSendQueued(): Promise<void> {
  const result = await sendQueued()
  if (!result.ok)
    showSendFailure(result.reason)
}

async function handleCancelQueued(messageId: string): Promise<void> {
  if (!await cancelQueued(messageId)) {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorQueueRemoveFailed'),
    })
  }
}

async function handleApply(messageId: string): Promise<void> {
  const outcome = await applyProposal(messageId)
  if (outcome.ok) {
    toast.show({
      tone: 'success',
      title: t('script.editor.ai.proposal.appliedToast'),
    })
    return
  }
  if (outcome.reason === 'stale' || outcome.reason === 'busy' || outcome.reason === 'empty')
    return
  if (outcome.reason === 'wrong-scene') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.proposal.wrongScene'),
    })
    return
  }
  toast.show({
    tone: 'error',
    title: t('script.editor.ai.proposal.applyFailed'),
  })
}

async function handleUndo(messageId: string): Promise<void> {
  const outcome = await undoProposal(messageId)
  if (outcome.ok) {
    toast.show({
      tone: 'success',
      title: t('script.editor.ai.proposal.undoToast'),
    })
    return
  }
  if (outcome.reason === 'busy' || outcome.reason === 'empty')
    return
  if (outcome.reason === 'wrong-scene') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.proposal.wrongSceneUndo'),
    })
    return
  }
  toast.show({
    tone: 'error',
    title: outcome.reason === 'stale'
      ? t('script.editor.ai.proposal.undoFailed')
      : t('script.editor.ai.proposal.undoError'),
  })
}

function handleCreateConversation(): void {
  void startConversation()
  conversationsOpen.value = false
}
</script>

<template>
  <section class="flex h-full min-h-0 flex-col" data-script-ai-panel aria-labelledby="script-ai-title">
    <header class="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2">
      <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft">
        <Sparkles class="size-3.5 text-accent-soft-foreground" :stroke-width="1.8" aria-hidden="true" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 id="script-ai-title" class="truncate text-[13.5px] font-semibold text-ink">
          {{ $t('script.editor.ai.title') }}
        </h2>
        <p class="truncate text-[12px] text-muted">
          {{ sceneLabel }}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        class="h-7 shrink-0 px-2"
        :aria-label="$t('script.editor.ai.historyAriaLabel')"
        :title="$t('script.editor.ai.history')"
        @click="conversationsOpen = true"
      >
        <History class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class="h-7 shrink-0 gap-1 px-2 text-[12px]"
        :aria-label="$t('script.editor.ai.manageSkillsAriaLabel')"
        @click="skillsOpen = true"
      >
        <WandSparkles class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
        {{ $t('script.editor.ai.skillsButton') }}
      </Button>
    </header>

    <div
      ref="viewport"
      class="min-h-0 flex-1 overflow-y-auto px-4 py-4"
      role="log"
      :aria-label="$t('script.editor.ai.listAriaLabel')"
      @scroll.passive="onScroll"
    >
      <div v-if="messages.length === 0">
        <p class="text-[11px] font-semibold tracking-wide text-muted uppercase">
          {{ $t('script.editor.ai.contextKicker') }}
        </p>
        <p class="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
          {{ $t('script.editor.ai.contextDescription') }}
        </p>

        <div v-if="pinnedSkills.length > 0" class="mt-4 grid gap-2">
          <button
            v-for="skill in pinnedSkills"
            :key="skill.id"
            type="button"
            class="group cursor-pointer rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-accent hover:bg-accent-soft/60"
            @click="composer?.insertSkill(skill)"
          >
            <span class="flex items-baseline gap-1.5">
              <span class="block truncate text-[13px] font-semibold text-ink transition-colors group-hover:text-accent-soft-foreground">
                {{ skill.label }}
              </span>
              <span class="shrink-0 text-[12px] text-muted">/{{ skill.handle }}</span>
              <Plus
                class="ml-auto size-3.5 shrink-0 self-center text-muted transition-colors group-hover:text-accent-soft-foreground"
                :stroke-width="1.8"
                aria-hidden="true"
              />
            </span>
            <span class="mt-1 line-clamp-2 block text-[12px] leading-relaxed text-muted">
              {{ skill.prompt }}
            </span>
          </button>
        </div>

        <div v-else class="mt-4 rounded-xl border border-dashed border-line px-3 py-4 text-center">
          <p class="text-[13px] text-ink-soft">
            {{ $t('script.editor.ai.noPinned') }}
          </p>
          <Button variant="ghost" size="sm" class="mt-2 h-7 px-2 text-[12px]" @click="skillsOpen = true">
            {{ $t('script.editor.ai.goPinSkills') }}
          </Button>
        </div>

        <p class="mt-4 text-[12px] leading-relaxed text-muted">
          {{ $t('script.editor.ai.selectionHint') }}
        </p>
      </div>

      <div v-else class="flex flex-col">
        <div v-for="item in items" :key="item.message.id" :class="item.spacingClass">
          <AiMessageBubble
            :message="item.message"
            :can-retry="canRetry(item.message)"
            :can-continue="canContinue(item.message)"
            :can-undo="Boolean(item.message.proposal?.applyId)"
            @retry="handleRetry(item.message.id)"
            @continue="handleContinue(item.message.id)"
            @apply="handleApply(item.message.id)"
            @dismiss="dismissProposal(item.message.id)"
            @undo="handleUndo(item.message.id)"
          />
          <template v-for="compaction in compactionsByMessage.get(item.message.id) ?? []" :key="compaction.id">
            <AiCompactionDivider :compaction="compaction" />
          </template>
        </div>
      </div>
    </div>

    <div
      v-if="compacting"
      class="flex shrink-0 items-center gap-1.5 border-t border-line px-4 py-1.5 text-[12px] text-muted"
      role="status"
    >
      <Loader2 class="size-3 animate-spin shrink-0" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ $t('script.editor.ai.compacting') }}</span>
    </div>

    <div
      v-if="hasUsageRow && contextUsage"
      class="flex shrink-0 items-center gap-2 border-t border-line px-4 pt-1.5 pb-0 text-[11.5px] text-muted"
      :title="$t('script.editor.ai.usage.title')"
    >
      <span class="h-1 min-w-16 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <span
          class="block h-full rounded-full transition-[width] duration-300"
          :class="contextUsage.percent >= 80 ? 'bg-warning' : 'bg-accent'"
          :style="{ width: `${contextUsage.percent}%` }"
        />
      </span>
      <span class="shrink-0 font-medium text-ink-soft">
        {{ $t('script.editor.ai.usage.percent', { percent: contextUsage.percent }) }}
      </span>
      <span class="shrink-0 font-mono text-[11px]">
        {{ $t('script.editor.ai.usage.tokens', { used: formatCompactTokens(contextUsage.total), window: formatCompactTokens(contextUsage.window) }) }}
      </span>
      <span v-if="contextUsage.cachePercent !== null" class="shrink-0">
        {{ $t('script.editor.ai.usage.cache', { percent: contextUsage.cachePercent }) }}
      </span>
    </div>

    <Alert
      v-if="aiNotConfigured"
      tone="warning"
      inline
      class="mx-4 mb-2 shrink-0"
      :message="$t('script.editor.ai.errorNotConfigured')"
    >
      <Button variant="ghost" size="sm" class="mt-1 h-7 px-2 text-[12px]" @click="goConfigureAi">
        {{ $t('script.editor.ai.configureAi') }}
      </Button>
    </Alert>

    <AiComposer
      ref="composer"
      :script-id="props.scriptId"
      :streaming="streaming"
      :queued="queued"
      :seamless="hasUsageRow"
      @send="handleSend"
      @stop="stop"
      @remove-queued="handleCancelQueued"
      @send-queued="handleSendQueued"
    />

    <AiSkillsDialog v-model:open="skillsOpen" />

    <AiConversationDialog
      :open="conversationsOpen"
      :conversations="conversations"
      :active-id="activeConversation?.id ?? null"
      @update:open="conversationsOpen = $event"
      @select="selectConversation"
      @create="handleCreateConversation"
      @rename="renameConversation"
      @delete="deleteConversation"
    />
  </section>
</template>
