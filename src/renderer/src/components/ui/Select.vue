<script setup lang="ts">
/**
 * Select built on Reka UI primitives; the trigger keeps the input height and border.
 */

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

export interface SelectOption {
  value: string
  label: string
}

defineProps<{
  id?: string
  options: SelectOption[]
  placeholder?: string
  ariaLabel?: string
}>()

const model = defineModel<string>()
</script>

<template>
  <SelectRoot v-model="model">
    <SelectTrigger
      :id="id"
      :aria-label="ariaLabel"
      class="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-surface px-3 text-[13.5px] text-ink shadow-field transition-shadow outline-none hover:shadow-field-hover focus-visible:shadow-field-focus data-[placeholder]:text-muted"
    >
      <SelectValue :placeholder="placeholder ?? '请选择'" />
      <ChevronDown class="size-3.5 shrink-0 text-muted" />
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
            class="relative flex cursor-pointer select-none items-center gap-2 rounded-md py-1.5 pr-2 pl-7 text-[13px] text-ink-soft outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-default data-[highlighted]:text-ink"
          >
            <SelectItemIndicator class="absolute left-2">
              <Check class="size-3.5 text-accent-soft-foreground" />
            </SelectItemIndicator>
            <SelectItemText>{{ option.label }}</SelectItemText>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
