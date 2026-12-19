/**
 * Script cover default formatting shared by the renderer and HTML/PDF export.
 *
 * The footer date uses a long English form matching the cover template regardless of interface locale.
 */

import type { AppLocale, ScriptCoverDto } from '@shared/types'

export const SCRIPT_COVER_DEFAULT_AUTHOR = 'Red'

export function formatScriptCoverDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date)
}

export function defaultScriptCoverRole(locale: AppLocale): string {
  return locale === 'zh'
    ? '编剧'
    : 'Screenwriter'
}

export function resolveScriptCoverDefaults(input: {
  name: string
  createdAt: string
  role: string
  author: string
}): ScriptCoverDto {
  return {
    title: input.name,
    role: input.role,
    author: input.author,
    date: formatScriptCoverDate(input.createdAt),
    contact: '',
    draft: '',
  }
}
