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
import type { ScriptAiBridge } from '@renderer/types/script-ai'
import type { AiChatSkillRef, ScriptAiRef } from '@shared/types'
import AiComposer from '@renderer/components/ai/AiComposer.vue'
import AiConversationDialog from '@renderer/components/ai/AiConversationDialog.vue'
import AiMessageBubble from '@renderer/components/ai/AiMessageBubble.vue'
import AiSkillsDialog from '@renderer/components/ai/AiSkillsDialog.vue'
import Button from '@renderer/components/ui/Button.vue'
import { useScriptAiChat } from '@renderer/composables/useScriptAiChat'
import { useScriptAiSkills } from '@renderer/composables/useScriptAiSkills'
import { useToast } from '@renderer/composables/useToast'
import { History, Plus, Sparkles, WandSparkles } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  scriptId: string
  bridge: ScriptAiBridge
}>()

const { pinnedSkills, refresh: refreshSkills } = useScriptAiSkills()
const { t } = useI18n()
const toast = useToast()

onMounted(() => {
  void refreshSkills().catch(() => {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.skillsLoadFailed'),
    })
  })
})

const {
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

async function handleSend(payload: { text: string, skills: AiChatSkillRef[], refs: ScriptAiRef[] }): Promise<void> {
  const result = await send(payload)
  if (result.ok) {
    composer.value?.clear()
    stickToBottom = true
    return
  }
  if (result.reason === 'no-scene') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorNoScene'),
    })
    return
  }
  if (result.reason === 'no-editor') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorNoEditor'),
    })
    return
  }
  if (result.reason === 'busy') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorBusy'),
    })
    return
  }
  if (result.reason === 'skill-too-long') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorSkillTooLong'),
    })
    return
  }
  if (result.reason === 'skill-missing') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorSkillMissing'),
    })
    return
  }
  if (result.reason === 'flush-failed') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorFlushFailed'),
    })
    return
  }
  if (result.reason === 'failed') {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorMessage'),
    })
  }
}

async function handleRetry(messageId: string): Promise<void> {
  if (!await retry(messageId, 'regenerate')) {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorMessage'),
    })
  }
}

async function handleContinue(messageId: string): Promise<void> {
  if (!await retry(messageId, 'continue')) {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorMessage'),
    })
  }
}

async function handleSendQueued(): Promise<void> {
  if (!await sendQueued()) {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorMessage'),
    })
  }
}

async function handleCancelQueued(messageId: string): Promise<void> {
  if (!await cancelQueued(messageId)) {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.errorMessage'),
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
  if (outcome.reason === 'stale' || outcome.reason === 'busy')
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
  toast.show(await undoProposal(messageId)
    ? {
        tone: 'success',
        title: t('script.editor.ai.proposal.undoToast'),
      }
    : {
        tone: 'error',
        title: t('script.editor.ai.proposal.undoFailed'),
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
        </div>
      </div>
    </div>

    <AiComposer
      ref="composer"
      :script-id="props.scriptId"
      :streaming="streaming"
      :queued="queued"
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
