/**
 * Renderer i18n: Chinese and English bundles, locale persistence and `<html lang>` sync.
 *
 * The locale lives in `lamp:locale` and is the single source of truth for both the switch controls
 * and `<html lang>`; the first run follows the operating system language, falling back to English.
 * Every change is mirrored to the main process so locale-aware main-process prompts follow the UI.
 */

import type { AppLocale } from '@shared/types'
import { useStorage } from '@vueuse/core'
import { watch } from 'vue'
import { createI18n } from 'vue-i18n'
import enApp from './locales/en/app.json'
import enEditor from './locales/en/script-editor.json'
import enShell from './locales/en/script-shell.json'
import enWorkspace from './locales/en/workspace.json'
import zhApp from './locales/zh/app.json'
import zhEditor from './locales/zh/script-editor.json'
import zhShell from './locales/zh/script-shell.json'
import zhWorkspace from './locales/zh/workspace.json'

export type { AppLocale }

const LOCALE_STORAGE_KEY = 'lamp:locale'

function detectLocale(): AppLocale {
  return navigator.language.toLowerCase().startsWith('zh')
    ? 'zh'
    : 'en'
}

export const locale = useStorage<AppLocale>(LOCALE_STORAGE_KEY, detectLocale())

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: locale.value,
  fallbackLocale: 'zh',
  messages: {
    zh: {
      ...zhApp,
      ...zhWorkspace,
      script: {
        ...zhShell.script,
        ...zhEditor.script,
      },
    },
    en: {
      ...enApp,
      ...enWorkspace,
      script: {
        ...enShell.script,
        ...enEditor.script,
      },
    },
  },
})

export function setLocale(next: AppLocale): void {
  locale.value = next
}

watch(locale, (value) => {
  i18n.global.locale.value = value
  document.documentElement.lang = value === 'zh'
    ? 'zh-CN'
    : 'en'
  void window.api.setLocale(value).catch(() => {})
}, { immediate: true })
