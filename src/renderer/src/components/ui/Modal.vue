<script setup lang="ts">
/**
 * Dialog shell over the reka-ui Dialog primitive.
 *
 * Focus trapping, Escape handling and portal placement come from reka-ui; this wrapper owns only
 * the panel visuals and exposes header and footer slots so callers never reach for the
 * dialog context.
 */

import type { VariantProps } from 'class-variance-authority'
import Tooltip from '@renderer/components/ui/Tooltip.vue'
import { cn } from '@renderer/lib/utils'
import { cva } from 'class-variance-authority'
import { X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    open: boolean
    title?: string
    description?: string
    size?: NonNullable<Variants['size']>
    titleVisible?: boolean
    stacked?: boolean
    dismissible?: boolean
    close?: boolean
    class?: string
  }>(),
  {
    size: 'md',
    titleVisible: true,
    stacked: false,
    dismissible: true,
    close: true,
  },
)

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const { t } = useI18n()
const slots = useSlots()
const hasHeaderTitle = computed(() => Boolean(slots['header-title']))
const hasHeaderActions = computed(() => Boolean(slots['header-actions']))
const hasFooter = computed(() => Boolean(slots.footer))

const panel = cva(
  'fixed top-1/2 left-1/2 flex max-h-[calc(100vh-4rem)] w-[calc(100vw-3rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-card bg-surface shadow-overlay',
  {
    variants: {
      size: {
        sm: 'sm:max-w-md',
        md: 'sm:max-w-xl',
        lg: 'sm:max-w-3xl',
        full: 'sm:max-w-5xl',
      },
    },
    defaultVariants: { size: 'md' },
  },
)

type Variants = VariantProps<typeof panel>

function closeDialog(): void {
  emit('update:open', false)
}

function blockDismiss(event: Event): void {
  if (!props.dismissible) {
    event.preventDefault()
  }
}
</script>

<template>
  <DialogRoot :open="open" @update:open="(value) => emit('update:open', value)">
    <DialogPortal>
      <DialogOverlay
        class="fixed inset-0 bg-backdrop backdrop-blur-[2px]"
        :class="stacked ? 'z-[60]' : 'z-40'"
      />
      <DialogContent
        :class="cn(panel({ size }), stacked ? 'z-[70]' : 'z-50', props.class)"
        @escape-key-down="blockDismiss"
        @pointer-down-outside="blockDismiss"
      >
        <header
          class="flex gap-3 px-5 pt-5"
          :class="hasHeaderTitle ? 'items-center sm:px-6' : 'items-start'"
        >
          <div class="min-w-0 flex-1">
            <DialogTitle
              v-if="title"
              :class="titleVisible ? 'text-[22px] leading-tight text-ink' : 'sr-only'"
            >
              {{ title }}
            </DialogTitle>
            <DialogTitle v-else class="sr-only">
              {{ t('app.common.close') }}
            </DialogTitle>
            <DialogDescription v-if="description" class="mt-1.5 text-[13px] leading-5 text-muted">
              {{ description }}
            </DialogDescription>
            <DialogDescription v-else class="sr-only">
              {{ title ?? t('app.common.close') }}
            </DialogDescription>
            <slot name="header-title" />
          </div>

          <div v-if="hasHeaderActions" class="flex shrink-0 items-center gap-2">
            <slot name="header-actions" />
          </div>

          <Tooltip v-if="props.close" :content="t('app.common.close')">
            <DialogClose
              class="no-drag grid shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-fill hover:text-ink"
              :class="hasHeaderTitle ? 'size-9' : '-mt-1 size-8'"
              :aria-label="t('app.common.close')"
            >
              <X class="size-4" :stroke-width="1.8" aria-hidden="true" />
            </DialogClose>
          </Tooltip>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4" :class="hasHeaderTitle && 'sm:px-6'">
          <slot />
        </div>

        <footer
          v-if="hasFooter"
          class="flex items-center justify-end gap-2 border-t border-line px-5 py-3"
        >
          <slot name="footer" :close="closeDialog" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
