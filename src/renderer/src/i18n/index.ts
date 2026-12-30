/**
 * Renderer i18n setup: the shared vue-i18n instance and the typed global message schema.
 *
 * Chinese is the product default and English is the fallback, so a missing key is visible in review
 * instead of rendering empty.
 */

import type { MessageSchema } from './locales/zh-CN'
import { createI18n } from 'vue-i18n'
import enUS from './locales/en-US'
import zhCN from './locales/zh-CN'

declare module 'vue-i18n' {
  interface DefineLocaleMessage extends MessageSchema {}
}

export const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  fallbackLocale: 'en-US',
  messages: {
    'en-US': enUS,
    'zh-CN': zhCN,
  },
})
