<script setup lang="ts">
/**
 * Window header: breadcrumb, command palette trigger and theme menu.
 *
 * The whole strip is a drag region so the window can be moved from the content area; every
 * interactive child opts out with `no-drag`.
 */

import type { ThemePreference } from '@renderer/composables/useAppearance'
import Button from '@renderer/components/ui/Button.vue'
import Kbd from '@renderer/components/ui/Kbd.vue'
import { useAppearance } from '@renderer/composables/useAppearance'
import { usePreferredDark } from '@vueuse/core'
import { ChevronRight, Monitor, Moon, Search, Sun } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const emit = defineEmits<{ openCommand: [] }>()

const route = useRoute()
const { mode } = useAppearance()
const prefersDark = usePreferredDark()

const title = computed(() => (route.meta.title as string | undefined) ?? 'inksss')

const isDark = computed(() => mode.value === 'dark' || (mode.value === 'auto' && prefersDark.value))
const themeIcon = computed(() => (mode.value === 'auto'
  ? Monitor
  : isDark.value ? Moon : Sun))

const themeOptions: { value: ThemePreference, label: string }[] = [
  { value: 'auto', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

function setMode(value: unknown): void {
  mode.value = value as ThemePreference
}
</script>

<template>
  <header
    class="drag-region flex h-14 shrink-0 items-center gap-3 border-b border-line bg-canvas/85 px-6 backdrop-blur"
  >
    <div class="flex items-center gap-1.5 text-[12px] text-muted">
      <span>工作台</span>
      <ChevronRight class="size-3 opacity-60" />
      <span class="font-medium text-ink">{{ title }}</span>
    </div>

    <div class="no-drag ml-auto flex items-center gap-2">
      <button
        type="button"
        class="flex h-8 items-center gap-2 rounded-lg border border-line bg-surface pr-1.5 pl-2.5 text-[12.5px] text-muted transition-colors hover:bg-fill hover:text-ink"
        @click="emit('openCommand')"
      >
        <Search class="size-3.5" />
        <span>搜索或跳转</span>
        <Kbd>⌘K</Kbd>
      </button>

      <DropdownMenuRoot>
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon" aria-label="切换主题">
            <component :is="themeIcon" class="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            :side-offset="6"
            align="end"
            class="z-50 w-40 rounded-lg bg-surface p-1 shadow-overlay"
          >
            <DropdownMenuLabel class="px-2 py-1 text-[10.5px] tracking-[0.12em] text-muted uppercase">
              外观
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup :model-value="mode" @update:model-value="setMode">
              <DropdownMenuRadioItem
                v-for="option in themeOptions"
                :key="option.value"
                :value="option.value"
                class="relative flex h-8 cursor-pointer items-center rounded-md pr-2 pl-6 text-[12.5px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
              >
                <span
                  v-if="mode === option.value"
                  class="absolute left-2 size-1.5 rounded-full bg-accent"
                />
                {{ option.label }}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator class="my-1 h-px bg-line" />
            <p class="px-2 py-1 text-[11px] leading-4 text-muted">
              主题保存在本机，不随账号同步
            </p>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>
  </header>
</template>
