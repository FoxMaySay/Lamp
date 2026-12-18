<script setup lang="ts">
/**
 * Bottom-right toast stack. aria-live="polite" announces without stealing focus from the composer.
 */

import type { ToastTone } from '@renderer/composables/useToast'
import { useToast } from '@renderer/composables/useToast'
import { CircleCheck, Info, TriangleAlert, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

const { items, dismiss } = useToast()
const { t } = useI18n()

const toneIcon = {
  success: CircleCheck,
  info: Info,
  error: TriangleAlert,
} as const

const toneClass: Record<ToastTone, string> = {
  success: 'text-success',
  info: 'text-ink-soft',
  error: 'text-danger',
}
</script>

<template>
  <div
    aria-live="polite"
    class="pointer-events-none fixed right-0 bottom-0 z-50 flex flex-col items-end p-5"
  >
    <TransitionGroup name="toast" tag="div" class="flex w-80 flex-col gap-2">
      <div
        v-for="item in items"
        :key="item.id"
        class="pointer-events-auto flex items-start gap-2.5 rounded-xl bg-surface p-3 shadow-overlay"
      >
        <component :is="toneIcon[item.tone]" class="mt-0.5 size-4 shrink-0" :class="[toneClass[item.tone]]" />
        <div class="min-w-0 flex-1">
          <p class="text-[13px] font-medium text-ink">
            {{ item.title }}
          </p>
          <p v-if="item.description" class="mt-0.5 text-[12px] leading-5 text-muted">
            {{ item.description }}
          </p>
        </div>
        <button
          type="button"
          :aria-label="t('app.common.toastClose')"
          class="text-muted transition-colors hover:text-ink"
          @click="dismiss(item.id)"
        >
          <X class="size-3.5" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
