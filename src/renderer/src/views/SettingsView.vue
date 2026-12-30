<script setup lang="ts">
/**
 * Settings view: theme and interface language, both applied immediately and persisted.
 */

import type { ThemeMode } from '@shared/types'
import type { AppLocale } from '../composables/usePreferences'
import { Check } from 'lucide-vue-next'
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeader from '../components/AppHeader.vue'
import { usePreferences } from '../composables/usePreferences'

const { t } = useI18n()
const { theme, locale, setTheme, setLocale } = usePreferences()

const themeOptions = computed<Array<{ value: ThemeMode, label: string }>>(() => [
  {
    value: 'dark',
    label: t('settings.themeDark'),
  },
  {
    value: 'light',
    label: t('settings.themeLight'),
  },
])

const localeOptions = computed<Array<{ value: AppLocale, label: string }>>(() => [
  {
    value: 'zh-CN',
    label: t('settings.languageZh'),
  },
  {
    value: 'en-US',
    label: t('settings.languageEn'),
  },
])

function onThemeChange(value: unknown): void {
  if (value === 'dark' || value === 'light') {
    setTheme(value)
  }
}

function onLocaleChange(value: unknown): void {
  if (value === 'zh-CN' || value === 'en-US') {
    setLocale(value)
  }
}
</script>

<template>
  <div class="flex h-full flex-col bg-canvas text-fg">
    <AppHeader :title="t('settings.title')" back-to="/" />

    <main class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto w-full max-w-[640px] px-6 py-6">
        <section>
          <h2 class="text-caption font-medium text-fg-muted">
            {{ t('settings.appearance') }}
          </h2>
          <div class="mt-2 border-t border-line-subtle">
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line-subtle py-4">
              <div class="min-w-0">
                <p class="text-ui text-fg">
                  {{ t('settings.theme') }}
                </p>
                <p class="mt-0.5 text-caption text-fg-muted">
                  {{ t('settings.themeDescription') }}
                </p>
              </div>
              <RadioGroupRoot
                :model-value="theme"
                class="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-line bg-subtle p-0.5"
                :aria-label="t('settings.theme')"
                @update:model-value="onThemeChange"
              >
                <RadioGroupItem
                  v-for="option in themeOptions"
                  :key="option.value"
                  :value="option.value"
                  class="flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-ui text-fg-muted transition-colors duration-100 hover:text-fg data-[state=checked]:bg-state-selected data-[state=checked]:text-fg"
                >
                  <span class="grid size-3.5 shrink-0 place-items-center">
                    <Check
                      v-if="theme === option.value"
                      :size="14"
                      :stroke-width="1.5"
                      aria-hidden="true"
                    />
                  </span>
                  <span>{{ option.label }}</span>
                </RadioGroupItem>
              </RadioGroupRoot>
            </div>
          </div>
        </section>

        <section class="mt-8">
          <h2 class="text-caption font-medium text-fg-muted">
            {{ t('settings.language') }}
          </h2>
          <div class="mt-2 border-t border-line-subtle">
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line-subtle py-4">
              <div class="min-w-0">
                <p class="text-ui text-fg">
                  {{ t('settings.interfaceLanguage') }}
                </p>
                <p class="mt-0.5 text-caption text-fg-muted">
                  {{ t('settings.languageDescription') }}
                </p>
              </div>
              <RadioGroupRoot
                :model-value="locale"
                class="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-line bg-subtle p-0.5"
                :aria-label="t('settings.interfaceLanguage')"
                @update:model-value="onLocaleChange"
              >
                <RadioGroupItem
                  v-for="option in localeOptions"
                  :key="option.value"
                  :value="option.value"
                  class="flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-ui text-fg-muted transition-colors duration-100 hover:text-fg data-[state=checked]:bg-state-selected data-[state=checked]:text-fg"
                >
                  <span class="grid size-3.5 shrink-0 place-items-center">
                    <Check
                      v-if="locale === option.value"
                      :size="14"
                      :stroke-width="1.5"
                      aria-hidden="true"
                    />
                  </span>
                  <span>{{ option.label }}</span>
                </RadioGroupItem>
              </RadioGroupRoot>
            </div>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
