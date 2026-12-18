<script setup lang="ts">
/**
 * Action menu over the reka-ui DropdownMenu primitive, driven by a flat entry list.
 *
 * Entries are data rather than child components because every menu in the app is a short list of
 * actions; labels, separators and the danger tone stay consistent instead of being re-styled at each
 * call site.
 */

import type { Component } from 'vue'
import { cn } from '@renderer/lib/utils'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'

export type MenuEntry
  = | { type: 'label', label: string }
    | { type: 'separator' }
    | {
      type: 'item'
      label: string
      icon?: Component
      tone?: 'default' | 'danger'
      disabled?: boolean
      action: () => void
    }

const props = withDefaults(
  defineProps<{
    items: MenuEntry[]
    align?: 'start' | 'center' | 'end'
    sideOffset?: number
    class?: string
  }>(),
  { align: 'end', sideOffset: 6 },
)
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <slot />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :align="align"
        :side-offset="sideOffset"
        :class="
          cn(
            'z-50 min-w-40 rounded-lg bg-surface p-1 shadow-overlay',
            props.class,
          )
        "
      >
        <template v-for="(entry, index) in items" :key="index">
          <DropdownMenuLabel
            v-if="entry.type === 'label'"
            class="px-2 py-1 text-[10.5px] tracking-[0.12em] text-muted uppercase"
          >
            {{ entry.label }}
          </DropdownMenuLabel>
          <DropdownMenuSeparator
            v-else-if="entry.type === 'separator'"
            class="my-1 h-px bg-line"
          />
          <DropdownMenuItem
            v-else
            :disabled="entry.disabled"
            :class="
              cn(
                'flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-[12.5px] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
                entry.tone === 'danger'
                  ? 'text-danger data-[highlighted]:bg-danger-soft data-[highlighted]:text-danger'
                  : 'text-ink-soft data-[highlighted]:bg-default data-[highlighted]:text-ink',
              )
            "
            @select="entry.action()"
          >
            <component
              :is="entry.icon"
              v-if="entry.icon"
              class="size-4 shrink-0 text-muted"
              :stroke-width="1.8"
            />
            <span class="truncate">{{ entry.label }}</span>
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
