/**
 * UI locale contract shared by the i18n bundle and `<html lang>`.
 */

export const APP_LOCALES = ['zh', 'en'] as const

export type AppLocale = (typeof APP_LOCALES)[number]
