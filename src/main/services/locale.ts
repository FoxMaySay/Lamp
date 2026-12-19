/**
 * UI locale mirrored from the renderer into main-process preferences, so AI prompts and other
 * main-process copy follow the interface language instead of a hardcoded language.
 *
 * Falls back to the operating system locale before the renderer has synced its stored choice.
 */

import type { AppLocale } from '@shared/types'
import type { LocalStore } from '../data/store'
import { isAppLocale } from '@shared/types'
import { app } from 'electron'

export const PREF_APP_LOCALE = 'app.locale'

export function systemLocale(): AppLocale {
  return app.getLocale().toLowerCase().startsWith('zh')
    ? 'zh'
    : 'en'
}

export async function getAppLocale(store: LocalStore): Promise<AppLocale> {
  const state = await store.read()
  const stored = state.preferences[PREF_APP_LOCALE]
  return isAppLocale(stored)
    ? stored
    : systemLocale()
}

export async function setAppLocale(store: LocalStore, value: unknown): Promise<void> {
  if (!isAppLocale(value))
    return
  await store.update((state) => {
    if (state.preferences[PREF_APP_LOCALE] !== value)
      state.preferences[PREF_APP_LOCALE] = value
  })
}
