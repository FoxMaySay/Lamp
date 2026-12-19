<script setup lang="ts">
/**
 * One chat message: the author's on the right, the assistant's reply as a card on the left.
 *
 * The bubble only renders state it is given — send, stop, retry and proposal actions are emitted
 * upward, so the panel stays the single place that talks to the chat composable.
 */

import type { ScriptAiMessage } from '@renderer/types/script-ai'
import Button from '@renderer/components/ui/Button.vue'
import { useToast } from '@renderer/composables/useToast'
import { CircleStop, Copy } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AiMarkdown from './AiMarkdown.vue'
import AiProposalPreview from './AiProposalPreview.vue'

const props = withDefaults(defineProps<{
  message: ScriptAiMessage
  canRetry?: boolean
  canUndo?: boolean
}>(), {
  canRetry: false,
  canUndo: false,
})

const emit = defineEmits<{
  retry: []
  apply: []
  dismiss: []
  undo: []
}>()

const { t } = useI18n()
const toast = useToast()

const isUser = computed(() => props.message.role === 'user')
const isWaiting = computed(() => props.message.status === 'streaming' && props.message.content.trim() === '')
const canCopy = computed(() => !isUser.value && props.message.status !== 'streaming' && props.message.content.trim() !== '')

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
    <div v-if="isUser && message.skills?.length" class="mb-1 flex flex-wrap justify-end gap-1">
      <span
        v-for="skill in message.skills"
        :key="skill.id"
        class="rounded-md bg-accent-soft px-1.5 py-0.5 text-[12px] font-semibold text-accent-soft-foreground"
      >
        {{ skill.label }}
      </span>
    </div>

    <p
      v-if="isUser"
      class="ml-auto max-w-[85%] rounded-xl bg-accent-soft px-3 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words text-ink"
    >
      {{ message.content }}
    </p>

    <div
      v-else
      class="rounded-xl border border-line bg-surface-2 px-3.5 py-3"
      :aria-busy="message.status === 'streaming'"
    >
      <div v-if="isWaiting" class="flex items-center gap-1.5" role="status" :aria-label="$t('script.editor.ai.streaming')">
        <span class="ai-dot" />
        <span class="ai-dot" style="animation-delay: 160ms" />
        <span class="ai-dot" style="animation-delay: 320ms" />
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
        @apply="emit('apply')"
        @dismiss="emit('dismiss')"
        @undo="emit('undo')"
      />

      <div
        v-if="message.status === 'aborted'"
        class="mt-2 flex items-center gap-2 text-[12px] text-muted"
      >
        <CircleStop class="size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('script.editor.ai.stopped') }}</span>
        <Button v-if="canRetry" variant="ghost" size="sm" class="ml-auto h-7 px-2 text-[12px]" @click="emit('retry')">
          {{ $t('script.editor.ai.retry') }}
        </Button>
      </div>

      <div
        v-else-if="message.status === 'interrupted'"
        class="mt-2 flex items-center gap-2 text-[12px] text-muted"
      >
        <CircleStop class="size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('script.editor.ai.interrupted') }}</span>
        <Button v-if="canRetry" variant="ghost" size="sm" class="ml-auto h-7 px-2 text-[12px]" @click="emit('retry')">
          {{ $t('script.editor.ai.retry') }}
        </Button>
      </div>

      <div
        v-else-if="message.status === 'error'"
        class="mt-2 rounded-xl border border-accent-line bg-accent-soft px-2.5 py-2 text-[13px] text-accent-soft-foreground"
        role="alert"
      >
        <p>{{ $t(message.errorKey ?? 'script.editor.ai.errorMessage') }}</p>
        <Button v-if="canRetry" variant="ghost" size="sm" class="mt-1 h-7 px-2 text-[12px]" @click="emit('retry')">
          {{ $t('script.editor.ai.retry') }}
        </Button>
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
