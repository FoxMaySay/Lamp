/**
 * Key-value preferences persisted in SQLite for settings that the main process must read:
 * desktop update auto-check and last check time.
 *
 * Renderer-only preferences (theme, locale, panel widths) stay in localStorage.
 */

import type { LocalStore } from '../data/store'

export const PREF_UPDATE_AUTO_CHECK = 'updates.autoCheck'
export const PREF_UPDATE_LAST_CHECKED = 'updates.lastCheckedAt'

export function readBoolPreference(
  preferences: Record<string, string>,
  key: string,
  fallback: boolean,
): boolean {
  const stored = preferences[key]
  if (stored === 'true') {
    return true
  }
  if (stored === 'false') {
    return false
  }
  return fallback
}

export async function setPreferences(
  store: LocalStore,
  entries: Record<string, string>,
): Promise<void> {
  await store.update((state) => {
    for (const [key, value] of Object.entries(entries)) {
      state.preferences[key] = value
    }
  }, ['app_preferences'])
}
