/**
 * Persistent appearance preferences: theme and interface language.
 *
 * Values are read before mount so the first render already has the saved theme and locale. Theme
 * changes are forwarded to the main process so native window chrome follows the renderer.
 */

import type { ThemeMode } from '@shared/types'
import { readonly, ref } from 'vue'
import { i18n } from '../i18n'

export const APP_LOCALES = ['zh-CN', 'en-US'] as const

export type AppLocale = (typeof APP_LOCALES)[number]

interface Preferences {
  theme: ThemeMode
  locale: AppLocale
}

const STORAGE_KEY = 'quill:preferences'
const DEFAULT_PREFERENCES: Preferences = {
  theme: 'dark',
  locale: 'zh-CN',
}

const initial = readPreferences()
const theme = ref<ThemeMode>(initial.theme)
const locale = ref<AppLocale>(initial.locale)

export function initializePreferences(): void {
  applyTheme(theme.value)
  applyLocale(locale.value)
  void window.api.setTheme(theme.value)
}

export function usePreferences() {
  function setTheme(nextTheme: ThemeMode): void {
    theme.value = nextTheme
    applyTheme(nextTheme)
    persist()
    void window.api.setTheme(nextTheme)
  }

  function setLocale(nextLocale: AppLocale): void {
    locale.value = nextLocale
    applyLocale(nextLocale)
    persist()
  }

  return {
    theme: readonly(theme),
    locale: readonly(locale),
    setTheme,
    setLocale,
  }
}

function applyTheme(nextTheme: ThemeMode): void {
  document.documentElement.dataset.theme = nextTheme
  document.documentElement.style.colorScheme = nextTheme
}

function applyLocale(nextLocale: AppLocale): void {
  i18n.global.locale.value = nextLocale
  document.documentElement.lang = nextLocale
}

function readPreferences(): Preferences {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) {
      return DEFAULT_PREFERENCES
    }

    const value: unknown = JSON.parse(stored)
    if (!value || typeof value !== 'object') {
      return DEFAULT_PREFERENCES
    }

    const record = value as Record<string, unknown>
    return {
      theme: record.theme === 'light'
        ? 'light'
        : 'dark',
      locale: record.locale === 'en-US'
        ? 'en-US'
        : 'zh-CN',
    }
  }
  catch {
    return DEFAULT_PREFERENCES
  }
}

function persist(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
      theme: theme.value,
      locale: locale.value,
    }))
  }
  catch {
    // A failed preference write must not affect the current session.
  }
}
