/**
 * Global appearance state (color mode) shared by the shell and the settings page.
 *
 * createGlobalState keeps a single instance per app, so the header menu and the settings radios
 * always agree without introducing a store.
 */
import { createGlobalState, useColorMode } from '@vueuse/core'

export type ThemePreference = 'auto' | 'light' | 'dark'

export const useAppearance = createGlobalState(() => {
  const mode = useColorMode<ThemePreference>({
    selector: 'html',
    attribute: 'class',
    storageKey: 'lamp:theme',
    modes: { light: '', dark: 'dark' },
    initialValue: 'light',
    emitAuto: true,
  })

  return { mode }
})
