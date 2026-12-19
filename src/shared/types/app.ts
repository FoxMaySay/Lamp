/**
 * Application-level facts read by the renderer through `window.api.info()`, plus the UI locale
 * shared by the renderer and main-process prompt selection.
 */

export const APP_LOCALES = ['zh', 'en'] as const

export type AppLocale = (typeof APP_LOCALES)[number]

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (APP_LOCALES as readonly string[]).includes(value)
}

export interface AppInfo {
  appName: string
  appVersion: string
  electron: string
  chrome: string
  node: string
  v8: string
  platform: string
  userData: string
}
