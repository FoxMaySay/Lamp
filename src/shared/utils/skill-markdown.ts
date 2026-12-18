/**
 * Parse a local Markdown skill file into a draft: optional `---` front matter supplies name,
 * description and category, otherwise the first heading names the skill and the first paragraph
 * describes it.
 *
 * The renderer parses before showing the draft preview; main re-validates the same fields with
 * the shared limits, so a tampered payload cannot bypass the rules.
 */

import type { SkillCategory } from '../types/settings'
import {
  DEFAULT_SKILL_CATEGORY,
  isSkillCategory,
  SKILL_CONTENT_MAX_LENGTH,
  SKILL_DESCRIPTION_MAX_LENGTH,
  SKILL_IMPORT_RAW_MAX_LENGTH,
  SKILL_NAME_MAX_LENGTH,
} from '../types/settings'

export type SkillDraftRejection = 'empty' | 'too-large' | 'name-required' | 'content-required'

export interface ParsedSkillDraft {
  name: string
  description: string
  category: SkillCategory
  content: string
}

export type SkillDraftResult
  = | { ok: true, draft: ParsedSkillDraft }
    | { ok: false, reason: SkillDraftRejection }

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

function stripExtension(fileName: string): string {
  const base = fileName.split(/[\\/]/u).pop() ?? fileName
  return base.replace(/\.[^.]+$/u, '').trim()
}

function clampLine(value: string, max: number): string {
  return value.replace(/\s+/gu, ' ').trim().slice(0, max)
}

function normalizeCategory(value: string | undefined): SkillCategory {
  const trimmed = value?.trim() ?? ''
  return isSkillCategory(trimmed)
    ? trimmed
    : DEFAULT_SKILL_CATEGORY
}

export function parseSkillMarkdown(fileName: string, raw: string): SkillDraftResult {
  if (raw.length > SKILL_IMPORT_RAW_MAX_LENGTH) {
    return { ok: false, reason: 'too-large' }
  }
  const text = raw.replace(/\r\n/gu, '\n').trim()
  if (!text) {
    return { ok: false, reason: 'empty' }
  }

  const meta: Record<string, string> = {}
  let body = text
  const matter = FRONT_MATTER.exec(text)
  if (matter) {
    for (const line of matter[1].split('\n')) {
      const separator = line.indexOf(':')
      if (separator <= 0) {
        continue
      }
      const key = line.slice(0, separator).trim().toLowerCase()
      const value = line.slice(separator + 1).trim().replace(/^["']|["']$/gu, '')
      if (key && value) {
        meta[key] = value
      }
    }
    body = text.slice(matter[0].length).trim()
  }

  if (!body.slice(0, SKILL_CONTENT_MAX_LENGTH).trim()) {
    return { ok: false, reason: 'content-required' }
  }

  const lines = body.split('\n')
  const heading = lines.find(line => /^#{1,3}\s+\S/u.test(line))
  const headingText = heading
    ? heading.replace(/^#{1,3}\s+/u, '')
    : ''
  const name = clampLine(meta.name ?? meta.title ?? (headingText || stripExtension(fileName)), SKILL_NAME_MAX_LENGTH)
  if (!name) {
    return { ok: false, reason: 'name-required' }
  }

  const paragraph = lines.find(line =>
    line.trim().length > 0
    && !line.startsWith('#')
    && !/^[-*]\s/u.test(line.trim())
    && !/^\d+[.)]\s/u.test(line.trim()),
  ) ?? ''
  const description = clampLine(
    meta.description ?? (paragraph || headingText || name),
    SKILL_DESCRIPTION_MAX_LENGTH,
  )

  return {
    ok: true,
    draft: {
      name,
      description,
      category: normalizeCategory(meta.category),
      content: body.slice(0, SKILL_CONTENT_MAX_LENGTH),
    },
  }
}
