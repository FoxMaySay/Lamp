<script setup lang="ts">
/**
 * Command palette (⌘K): a light filter over navigation, appearance and language actions.
 *
 * Keyboard handling stays here: arrows move the highlight, Enter runs it, and the dialog closes
 * itself on Escape.
 */

import type { ThemePreference } from '@renderer/composables/useAppearance'
import type { AppLocale } from '@renderer/i18n'
import type { LucideIcon } from 'lucide-vue-next'
import Kbd from '@renderer/components/ui/Kbd.vue'
import { useAppearance } from '@renderer/composables/useAppearance'
import { setLocale } from '@renderer/i18n'
import { Aperture, Languages, LayoutGrid, Leaf, Lightbulb, Monitor, Moon, Search, Settings2, Sparkles, Sun } from 'lucide-vue-next'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

interface CommandItem {
  id: string
  group: string
  label: string
  hint?: string
  icon: LucideIcon
  run: () => void
}

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const router = useRouter()
const { t } = useI18n()
const { mode } = useAppearance()

const query = ref('')
const activeIndex = ref(0)

function setMode(next: ThemePreference): void {
  mode.value = next
}

function go(to: string): void {
  void router.push(to)
}

function setAppLocale(next: AppLocale): void {
  setLocale(next)
}

const commands = computed<CommandItem[]>(() => [
  {
    id: 'goto-workspace',
    group: t('app.palette.groups.navigate'),
    label: t('app.nav.workspace'),
    hint: t('app.palette.hints.workspace'),
    icon: LayoutGrid,
    run: () => go('/workspace'),
  },
  {
    id: 'goto-inspiration',
    group: t('app.palette.groups.navigate'),
    label: t('app.nav.inspiration'),
    hint: t('app.palette.hints.inspiration'),
    icon: Lightbulb,
    run: () => go('/inspiration'),
  },
  {
    id: 'goto-shots',
    group: t('app.palette.groups.navigate'),
    label: t('app.nav.shots'),
    hint: t('app.palette.hints.shots'),
    icon: Aperture,
    run: () => go('/shots'),
  },
  {
    id: 'goto-skills',
    group: t('app.palette.groups.navigate'),
    label: t('app.nav.skills'),
    hint: t('app.palette.hints.skills'),
    icon: Sparkles,
    run: () => go('/skills'),
  },
  {
    id: 'goto-settings',
    group: t('app.palette.groups.navigate'),
    label: t('app.nav.settings'),
    hint: t('app.palette.hints.settings'),
    icon: Settings2,
    run: () => go('/settings'),
  },
  {
    id: 'theme-auto',
    group: t('app.palette.groups.appearance'),
    label: t('app.topBar.themeAuto'),
    hint: t('app.palette.hints.themeAuto'),
    icon: Monitor,
    run: () => setMode('auto'),
  },
  {
    id: 'theme-light',
    group: t('app.palette.groups.appearance'),
    label: t('app.topBar.themeLight'),
    hint: t('app.palette.hints.themeLight'),
    icon: Sun,
    run: () => setMode('light'),
  },
  {
    id: 'theme-dark',
    group: t('app.palette.groups.appearance'),
    label: t('app.topBar.themeDark'),
    hint: t('app.palette.hints.themeDark'),
    icon: Moon,
    run: () => setMode('dark'),
  },
  {
    id: 'theme-eyecare',
    group: t('app.palette.groups.appearance'),
    label: t('app.topBar.themeEyecare'),
    hint: t('app.palette.hints.themeEyecare'),
    icon: Leaf,
    run: () => setMode('eyecare'),
  },
  {
    id: 'locale-zh',
    group: t('app.palette.groups.language'),
    label: t('app.palette.hints.localeZh'),
    icon: Languages,
    run: () => setAppLocale('zh'),
  },
  {
    id: 'locale-en',
    group: t('app.palette.groups.language'),
    label: t('app.palette.hints.localeEn'),
    icon: Languages,
    run: () => setAppLocale('en'),
  },
])

const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) {
    return commands.value
  }
  return commands.value.filter(item =>
    `${item.label}${item.hint ?? ''}${item.group}`.toLowerCase().includes(keyword),
  )
})

const grouped = computed(() => {
  const groups = new Map<string, CommandItem[]>()
  for (const item of filtered.value) {
    groups.set(item.group, [
      ...(groups.get(item.group) ?? []),
      item,
    ])
  }
  return [
    ...groups.entries(),
  ]
})

const flat = computed(() => filtered.value)

watch(
  () => props.open,
  (open) => {
    if (open) {
      query.value = ''
      activeIndex.value = 0
    }
  },
)

watch(query, () => {
  activeIndex.value = 0
})

function close(): void {
  emit('update:open', false)
}

function move(step: number): void {
  if (flat.value.length === 0) {
    return
  }
  activeIndex.value = (activeIndex.value + step + flat.value.length) % flat.value.length
}

function runActive(): void {
  const item = flat.value[activeIndex.value]
  if (!item) {
    return
  }
  item.run()
  close()
}
</script>

<template>
  <DialogRoot :open="open" @update:open="(value) => emit('update:open', value)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-backdrop backdrop-blur-[2px]" />
      <DialogContent
        class="fixed top-[16%] left-1/2 z-50 w-[min(560px,calc(100vw-48px))] -translate-x-1/2 overflow-hidden rounded-xl bg-surface shadow-overlay"
      >
        <DialogTitle class="sr-only">
          {{ t('app.palette.title') }}
        </DialogTitle>
        <DialogDescription class="sr-only">
          {{ t('app.palette.description') }}
        </DialogDescription>

        <div class="flex items-center gap-2 border-b border-line px-3.5">
          <Search class="size-4 shrink-0 text-muted" />
          <input
            v-model="query"
            type="text"
            :placeholder="t('app.palette.placeholder')"
            :aria-label="t('app.palette.placeholder')"
            class="h-11 min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-muted/70"
            @keydown.down.prevent="move(1)"
            @keydown.up.prevent="move(-1)"
            @keydown.enter.prevent="runActive"
          >
          <Kbd>Esc</Kbd>
        </div>

        <div class="max-h-80 overflow-y-auto p-2">
          <template v-for="[group, items] in grouped" :key="group">
            <p class="px-2 pt-1 pb-1 text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {{ group }}
            </p>
            <button
              v-for="item in items"
              :key="item.id"
              type="button"
              class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors"
              :class="flat[activeIndex]?.id === item.id
                ? 'bg-default text-ink'
                : 'text-ink-soft hover:bg-fill'"
              @mouseenter="activeIndex = flat.findIndex((entry) => entry.id === item.id)"
              @click="
                item.run();
                close()
              "
            >
              <component :is="item.icon" class="size-4 shrink-0 text-muted" :stroke-width="1.8" />
              <span class="min-w-0 flex-1 truncate text-[13px]">{{ item.label }}</span>
              <span v-if="item.hint" class="truncate text-[11.5px] text-muted">{{ item.hint }}</span>
            </button>
          </template>

          <p v-if="flat.length === 0" class="px-2.5 py-6 text-center text-[12.5px] text-muted">
            {{ t('app.palette.empty') }}
          </p>
        </div>

        <div class="flex items-center gap-3 border-t border-line px-3.5 py-2 text-[11px] text-muted">
          <span class="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> {{ t('app.palette.select') }}</span>
          <span class="flex items-center gap-1"><Kbd>↵</Kbd> {{ t('app.palette.run') }}</span>
          <span class="ml-auto">{{ t('app.name') }}</span>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
