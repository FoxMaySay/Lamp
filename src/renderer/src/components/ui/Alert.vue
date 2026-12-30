<script setup lang="ts">
/**
 * In-flow status banner for success, error, warning and info feedback.
 *
 * Errors announce assertively and everything else politely, so a failure interrupts the screen
 * reader while a hint waits its turn; brief overlay feedback still belongs to the toast stack.
 */

import type { VariantProps } from 'class-variance-authority'
import { cn } from '@renderer/lib/utils'
import { cva } from 'class-variance-authority'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-vue-next'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    tone?: NonNullable<Variants['tone']>
    title?: string
    message?: string
    inline?: boolean
    class?: string
  }>(),
  { tone: 'info' },
)

const box = cva(
  'flex items-start rounded-card shadow-soft',
  {
    variants: {
      tone: {
        error: 'bg-danger-soft text-danger-soft-foreground',
        success: 'bg-success-soft text-success-soft-foreground',
        warning: 'bg-warning-soft text-warning-soft-foreground',
        info: 'bg-surface-2 text-ink-soft',
      },
    },
    defaultVariants: { tone: 'info' },
  },
)

type Variants = VariantProps<typeof box>

const icon = computed(() => ({
  error: CircleAlert,
  success: CircleCheck,
  warning: TriangleAlert,
  info: Info,
})[props.tone])

const live = computed(() => props.tone === 'error'
  ? 'assertive'
  : 'polite')
</script>

<template>
  <div
    role="status"
    :aria-live="live"
    :class="cn(box({ tone }), inline ? 'gap-2.5 px-3 py-2' : 'gap-3 px-4 py-3', props.class)"
  >
    <component
      :is="icon"
      class="mt-0.5 shrink-0"
      :class="inline ? 'size-4' : 'size-[18px]'"
      :stroke-width="1.8"
    />
    <div class="min-w-0 flex-1">
      <p v-if="title" class="font-medium text-ink" :class="inline ? 'text-[12.5px]' : 'text-[13px]'">
        {{ title }}
      </p>
      <p
        v-if="message"
        class="leading-5 text-ink-soft"
        :class="[inline ? 'text-[12px]' : 'text-[12.5px]', title && 'mt-0.5']"
      >
        {{ message }}
      </p>
      <slot />
    </div>
  </div>
</template>
