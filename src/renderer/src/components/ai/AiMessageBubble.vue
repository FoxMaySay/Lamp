<script setup lang="ts">
/**
 * One chat message: the author's on the right, the assistant's reply as a card on the left.
 *
 * The bubble only renders state it is given — send, stop, retry and proposal actions are emitted
 * upward, so the panel stays the single place that talks to the chat composable.
 */

import type { ScriptAiMessage, ScriptAiSkillUse } from '@renderer/types/script-ai'
import Button from '@renderer/components/ui/Button.vue'
import { useToast } from '@renderer/composables/useToast'
import { ChevronDown, CircleStop, Copy, WandSparkles } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AiContextManifest from './AiContextManifest.vue'
import AiMarkdown from './AiMarkdown.vue'
import AiProposalPreview from './AiProposalPreview.vue'

const props = withDefaults(defineProps<{
  message: ScriptAiMessage
  canRetry?: boolean
  canContinue?: boolean
  canUndo?: boolean
}>(), {
  canRetry: false,
  canContinue: false,
  canUndo: false,
})

const emit = defineEmits<{
  retry: []
  continue: []
  apply: []
  dismiss: []
  undo: []
}>()

const { t } = useI18n()
const toast = useToast()

const isUser = computed(() => props.message.role === 'user')
const isWaiting = computed(() => props.message.status === 'streaming' && props.message.content.trim() === '')
const canCopy = computed(() => !isUser.value && props.message.status !== 'streaming' && props.message.content.trim() !== '')
const retryLabel = computed(() => props.message.content.trim() !== ''
  ? t('script.editor.ai.regenerate')
  : t('script.editor.ai.retry'))
const retryCount = computed(() => props.message.usage?.retryCount ?? 0)
const calledSkills = computed(() => props.message.context?.calledSkills ?? [])
const contextRefs = computed(() => props.message.context?.refs ?? [])
const hasManifest = computed(() => {
  const context = props.message.context
  if (!context)
    return false
  return Boolean(context.tokens) || Boolean(context.sceneTitle) || Boolean(context.truncated)
})
const expandedSkillId = ref('')
const expandedSkill = computed(() =>
  props.message.skills?.find(skill => skill.id === expandedSkillId.value) ?? null,
)

function skillChipText(skill: ScriptAiSkillUse): string {
  const handle = skill.handle || skill.label
  return skill.args
    ? `/${handle} · ${skill.args}`
    : `/${handle}`
}

function toggleSkillDetails(id: string): void {
  expandedSkillId.value = expandedSkillId.value === id
    ? ''
    : id
}

const terminalNote = computed(() => props.message.status === 'aborted'
  ? t('script.editor.ai.stopped')
  : t('script.editor.ai.interrupted', { count: props.message.content.trim().length }))

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.message.content)
    toast.show({
      tone: 'success',
      title: t('script.editor.ai.copied'),
    })
  }
  catch {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.copyFailed'),
    })
  }
}
</script>

<template>
  <div class="flex flex-col" :class="isUser ? 'items-end' : 'items-stretch'">
    <div
      v-if="isUser && ((message.skills?.length ?? 0) > 0 || contextRefs.length > 0 || hasManifest)"
      class="mb-1 flex max-w-[85%] flex-wrap items-center justify-end gap-1"
    >
      <button
        v-for="skill in message.skills"
        :key="skill.id"
        type="button"
        class="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md bg-accent-soft px-1.5 py-0.5 text-[12px] font-semibold text-accent-soft-foreground transition-opacity hover:opacity-80"
        :aria-expanded="expandedSkillId === skill.id"
        :title="skill.label"
        @click="toggleSkillDetails(skill.id)"
      >
        <span class="truncate">{{ skillChipText(skill) }}</span>
        <ChevronDown
          class="size-3 shrink-0 transition-transform"
          :class="expandedSkillId === skill.id ? 'rotate-180' : ''"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </button>
      <span
        v-for="contextRef in contextRefs"
        :key="`${contextRef.kind}:${contextRef.id}`"
        class="inline-flex max-w-full items-center rounded-md border border-line-strong bg-surface-2 px-1.5 py-0.5 text-[12px] font-semibold text-ink-soft"
        :title="contextRef.label"
      >
        <span class="truncate">@{{ contextRef.label || contextRef.id }}</span>
      </span>
      <AiContextManifest v-if="hasManifest" :context="message.context" />
    </div>

    <div
      v-if="isUser && expandedSkill"
      class="mt-1 ml-auto max-w-[85%] rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-[12px] leading-relaxed whitespace-pre-wrap break-words text-ink-soft"
    >
      {{ expandedSkill.expanded }}
    </div>

    <p
      v-if="isUser && message.content.trim() !== ''"
      class="ml-auto max-w-[85%] rounded-xl bg-accent-soft px-3 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words text-ink"
    >
      {{ message.content }}
    </p>

    <div
      v-else
      class="rounded-xl border border-line bg-surface-2 px-3.5 py-3"
      :aria-busy="message.status === 'streaming'"
    >
      <div
        v-if="isWaiting"
        class="flex items-center gap-1.5 text-[12px] text-muted"
        role="status"
        :aria-label="$t('script.editor.ai.streaming')"
      >
        <template v-if="message.retrying">
          <span>{{ $t('script.editor.ai.retrying', { attempt: message.retrying.attempt, max: message.retrying.maxRetries }) }}</span>
        </template>
        <template v-else>
          <span class="ai-dot" />
          <span class="ai-dot" style="animation-delay: 160ms" />
          <span class="ai-dot" style="animation-delay: 320ms" />
        </template>
      </div>

      <AiMarkdown
        v-else-if="message.content !== ''"
        :content="message.content"
        :streaming="message.status === 'streaming'"
      />

      <AiProposalPreview
        v-if="message.proposal"
        :proposal="message.proposal"
        :can-undo="canUndo"
        :can-regenerate="canRetry"
        @apply="emit('apply')"
        @dismiss="emit('dismiss')"
        @undo="emit('undo')"
        @regenerate="emit('retry')"
      />

      <div
        v-if="message.status === 'aborted' || message.status === 'interrupted'"
        class="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted"
      >
        <CircleStop class="size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ terminalNote }}</span>
        <Button v-if="canContinue" variant="ghost" size="sm" class="ml-auto h-7 px-2 text-[12px]" @click="emit('continue')">
          {{ $t('script.editor.ai.continue') }}
        </Button>
        <Button v-if="canRetry" variant="ghost" size="sm" :class="canContinue ? '' : 'ml-auto'" class="h-7 px-2 text-[12px]" @click="emit('retry')">
          {{ retryLabel }}
        </Button>
      </div>

      <div
        v-else-if="message.status === 'error'"
        class="mt-2 rounded-xl border border-accent-line bg-accent-soft px-2.5 py-2 text-[13px] text-accent-soft-foreground"
        role="alert"
      >
        <p>{{ $t(message.errorKey ?? 'script.editor.ai.errorMessage') }}</p>
        <Button v-if="canRetry" variant="ghost" size="sm" class="mt-1 h-7 px-2 text-[12px]" @click="emit('retry')">
          {{ retryLabel }}
        </Button>
      </div>

      <p v-if="!isUser && retryCount > 0" class="mt-2 text-[11.5px] text-muted">
        {{ $t('script.editor.ai.retried', { count: retryCount }) }}
      </p>

      <div
        v-if="calledSkills.length > 0"
        class="mt-2 flex flex-wrap items-center gap-1 text-[11.5px] text-muted"
      >
        <WandSparkles class="size-3 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('script.editor.ai.calledSkillsLabel') }}</span>
        <span
          v-for="skill in calledSkills"
          :key="skill.handle"
          class="rounded-md border border-line bg-surface px-1.5 py-0.5 font-medium text-ink-soft"
          :title="skill.label"
        >
          /{{ skill.handle }}
        </span>
      </div>

      <div v-if="canCopy" class="mt-2 flex items-center">
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 text-[12px] text-muted transition-colors hover:text-ink"
          :aria-label="$t('script.editor.ai.copy')"
          @click="copy"
        >
          <Copy class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
          {{ $t('script.editor.ai.copy') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ai-dot {
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--muted);
  animation: ai-dot-pulse 1.1s ease-in-out infinite;
}

@keyframes ai-dot-pulse {
  0%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }

  50% {
    opacity: 1;
    transform: translateY(-2px);
  }
}
</style>
