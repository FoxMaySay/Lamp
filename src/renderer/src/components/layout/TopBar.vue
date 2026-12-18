<script setup lang="ts">
/**
 * Window header: breadcrumb, command palette trigger, theme menu and language toggle.
 *
 * The whole strip is a drag region so the window can be moved from the content area; every
 * interactive child opts out with `no-drag`.
 */

import type { ThemePreference } from '@renderer/composables/useAppearance'
import Button from '@renderer/components/ui/Button.vue'
import Kbd from '@renderer/components/ui/Kbd.vue'
import { useAppearance } from '@renderer/composables/useAppearance'
import { useWorkbenchTitle } from '@renderer/composables/useWorkbenchTitle'
import { locale, setLocale } from '@renderer/i18n'
import { usePreferredDark } from '@vueuse/core'
import { ChevronRight, Languages, Monitor, Moon, Search, Sun } from 'lucide-vue-next'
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
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const emit = defineEmits<{ openCommand: [] }>()

const route = useRoute()
const { t } = useI18n()
const { mode } = useAppearance()
const prefersDark = usePreferredDark()
const workbenchTitle = useWorkbenchTitle()

const isWorkbench = computed(() => route.path.startsWith('/workbench/'))

const title = computed(() => {
  if (isWorkbench.value) {
    return workbenchTitle.value ?? t('app.pages.workbench')
  }
  return route.meta.titleKey
    ? t(route.meta.titleKey)
    : t('app.name')
})

const showPageTitle = computed(() => isWorkbench.value || route.meta.titleKey !== 'app.pages.workspace')

const isDark = computed(() => mode.value === 'dark' || (mode.value === 'auto' && prefersDark.value))
const themeIcon = computed(() => (mode.value === 'auto'
  ? Monitor
  : isDark.value
    ? Moon
    : Sun))

const themeOptions = computed<{ value: ThemePreference, label: string }[]>(() => [
  {
    value: 'auto',
    label: t('app.topBar.themeAuto'),
  },
  {
    value: 'light',
    label: t('app.topBar.themeLight'),
  },
  {
    value: 'dark',
    label: t('app.topBar.themeDark'),
  },
])

const localeLabel = computed(() => (locale.value === 'zh'
  ? t('app.topBar.localeZh')
  : t('app.topBar.localeEn')))

function setMode(value: unknown): void {
  mode.value = value as ThemePreference
}

function toggleLocale(): void {
  setLocale(locale.value === 'zh'
    ? 'en'
    : 'zh')
}
</script>

<template>
  <header
    class="drag-region flex h-14 shrink-0 items-center gap-3 border-b border-line bg-canvas/85 px-6 backdrop-blur"
  >
    <div class="flex items-center gap-1.5 text-[12px] text-muted">
      <span>{{ t('app.topBar.workspace') }}</span>
      <template v-if="showPageTitle">
        <ChevronRight class="size-3 opacity-60" />
        <span class="font-medium text-ink">{{ title }}</span>
      </template>
    </div>

    <div class="no-drag ml-auto flex items-center gap-2">
      <button
        type="button"
        class="flex h-8 items-center gap-2 rounded-lg border border-line bg-surface pr-1.5 pl-2.5 text-[12.5px] text-muted transition-colors hover:bg-fill hover:text-ink"
        @click="emit('openCommand')"
      >
        <Search class="size-3.5" />
        <span>{{ t('app.topBar.search') }}</span>
        <Kbd>⌘K</Kbd>
      </button>

      <Button
        variant="ghost"
        size="sm"
        class="gap-1.5 px-2"
        :aria-label="t('app.topBar.language')"
        :title="t('app.topBar.language')"
        @click="toggleLocale"
      >
        <Languages class="size-4" :stroke-width="1.8" />
        <span class="text-[12px] font-medium">{{ localeLabel }}</span>
      </Button>

      <DropdownMenuRoot>
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon" :aria-label="t('app.topBar.theme')">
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
              {{ t('app.topBar.appearance') }}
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
              {{ t('app.topBar.themeNote') }}
            </p>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>
  </header>
</template>
