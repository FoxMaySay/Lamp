<script setup lang="ts">
/**
 * Select built on Reka UI primitives with field and borderless inline trigger variants.
 */

import type { Component } from 'vue'
import { Check, ChevronDown } from 'lucide-vue-next'
import {
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export interface SelectOption {
  value: string
  label: string
  icon?: Component
  iconClass?: string
}

const props = defineProps<{
  id?: string
  options: SelectOption[]
  placeholder?: string
  ariaLabel?: string
  variant?: 'field' | 'plain'
}>()

const model = defineModel<string>()
const { t } = useI18n()
const selectedOption = computed(() => props.options.find(option => option.value === model.value))
</script>

<template>
  <SelectRoot v-model="model">
    <SelectTrigger
      :id="id"
      :aria-label="ariaLabel"
      class="flex w-full cursor-pointer items-center justify-between gap-2 text-ink transition-colors data-[placeholder]:text-muted"
      :class="variant === 'plain'
        ? 'h-8 rounded-md bg-transparent px-2 text-[13px] text-ink-soft hover:bg-fill hover:text-ink focus-visible:bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
        : 'h-9 rounded-xl bg-surface px-3 text-[14px] shadow-field outline-none hover:shadow-field-hover focus-visible:shadow-field-focus'"
    >
      <div class="flex min-w-0 items-center gap-2">
        <component
          :is="selectedOption.icon"
          v-if="selectedOption?.icon"
          class="size-4 shrink-0"
          :class="selectedOption.iconClass"
          :stroke-width="1.8"
        />
        <SelectValue
          class="truncate"
          :placeholder="placeholder ?? t('app.common.selectPlaceholder')"
        />
      </div>
      <ChevronDown class="size-4 shrink-0 text-muted" :stroke-width="1.8" aria-hidden="true" />
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        position="popper"
        :side-offset="6"
        class="z-50 max-h-64 min-w-[var(--reka-select-trigger-width)] overflow-hidden rounded-lg bg-surface p-1 shadow-overlay"
      >
        <SelectViewport>
          <SelectItem
            v-for="option in options"
            :key="option.value"
            :value="option.value"
            class="relative flex cursor-pointer select-none items-center gap-2 rounded-md py-1.5 text-[14px] text-ink-soft outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-default data-[highlighted]:text-ink"
            :class="option.icon ? 'pr-8 pl-9' : 'pr-2 pl-7'"
          >
            <component
              :is="option.icon"
              v-if="option.icon"
              class="absolute left-2 size-4 shrink-0"
              :class="option.iconClass"
              :stroke-width="1.8"
            />
            <SelectItemIndicator :class="option.icon ? 'absolute right-2' : 'absolute left-2'">
              <Check class="size-4 text-accent-soft-foreground" />
            </SelectItemIndicator>
            <SelectItemText>{{ option.label }}</SelectItemText>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
