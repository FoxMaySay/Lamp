<script setup lang="ts">
/**
 * Settings list row: fixed leading slot (icon or avatar), title/subtitle column, optional value,
 * trailing control and chevron. Interactive rows render as buttons so keyboard focus comes free.
 */

import type { Component } from 'vue'
import { ChevronRight } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    icon?: Component
    title: string
    subtitle?: string
    value?: string
    interactive?: boolean
    tone?: 'default' | 'danger'
    showDivider?: boolean
    showChevron?: boolean
    disabled?: boolean
  }>(),
  {
    interactive: false,
    tone: 'default',
    showDivider: false,
    showChevron: true,
    disabled: false,
  },
)

const emit = defineEmits<{ click: [] }>()
</script>

<template>
  <div>
    <component
      :is="props.interactive ? 'button' : 'div'"
      :type="props.interactive ? 'button' : undefined"
      :disabled="props.interactive ? props.disabled : undefined"
      class="flex min-h-[54px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors"
      :class="[
        props.interactive && 'cursor-pointer hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50',
      ]"
      @click="props.interactive && !props.disabled && emit('click')"
    >
      <slot name="leading">
        <span
          v-if="props.icon"
          class="grid size-8 shrink-0 place-items-center rounded-lg transition-colors"
          :class="props.tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-muted'"
        >
          <component :is="props.icon" class="size-[18px]" :stroke-width="1.8" />
        </span>
      </slot>

      <span class="min-w-0 flex-1">
        <span
          class="block truncate text-[13.5px] font-semibold"
          :class="props.tone === 'danger' ? 'text-danger' : 'text-ink'"
        >
          {{ props.title }}
        </span>
        <span v-if="props.subtitle" class="mt-0.5 block truncate text-[12px] text-muted">
          {{ props.subtitle }}
        </span>
      </span>

      <span v-if="props.value" class="max-w-[42%] shrink-0 truncate text-right text-[12.5px] text-muted">
        {{ props.value }}
      </span>

      <slot name="trailing" />

      <ChevronRight
        v-if="props.interactive && props.showChevron"
        class="size-4 shrink-0 text-muted"
        :stroke-width="1.8"
      />
    </component>
    <div v-if="props.showDivider" class="ml-[60px] h-px bg-line" />
  </div>
</template>
