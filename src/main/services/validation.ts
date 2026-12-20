/**
 * Turn validated values into store records and reject invalid ones with the shared error names.
 *
 * The rules are the shared pure functions; this file only maps their rejection reasons onto the
 * error registry and attaches `resource` / `field` / `max` details, so one code covers every column.
 */

import type { ScriptBlock, ScriptBlockType, ScriptCoverDto, ScriptKind, ScriptSceneHeadingParts } from '@shared/types'
import type { ScriptNameRejection } from '@shared/utils/script-name'
import type { ScriptTextRejection } from '@shared/utils/script-text'
import {
  isScriptBlockType,
  isScriptKind,
  isShotType,
  SCRIPT_BLOCK_TEXT_MAX_LENGTH,
  SCRIPT_COVER_AUTHOR_MAX_LENGTH,
  SCRIPT_COVER_CONTACT_MAX_LENGTH,
  SCRIPT_COVER_DATE_MAX_LENGTH,
  SCRIPT_COVER_DRAFT_MAX_LENGTH,
  SCRIPT_COVER_ROLE_MAX_LENGTH,
  SCRIPT_COVER_TITLE_MAX_LENGTH,
  SCRIPT_NAME_MAX_LENGTH,
  SCRIPT_SCENE_BLOCK_MAX_COUNT,
} from '@shared/types'
import {
  composeSceneHeading,
  normalizeScriptBlockText,
  readSceneHeadingParts,
} from '@shared/utils/script-blocks'
import { checkScriptName } from '@shared/utils/script-name'
import { checkScriptBody, checkScriptLine } from '@shared/utils/script-text'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'

export type ScriptTextResource = 'scene' | 'character' | 'location' | 'prop' | 'storyboard' | 'outline' | 'worldview' | 'note' | 'cover'

const NAME_REJECTION_ERROR: Record<ScriptNameRejection, 'SCRIPT_NAME_REQUIRED' | 'SCRIPT_NAME_TOO_LONG' | 'SCRIPT_NAME_SYMBOLS_ONLY'> = {
  'required': 'SCRIPT_NAME_REQUIRED',
  'too-long': 'SCRIPT_NAME_TOO_LONG',
  'symbols-only': 'SCRIPT_NAME_SYMBOLS_ONLY',
}

export function assertScriptName(raw: string): string {
  if (typeof raw !== 'string') {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'script', field: 'name' })
  }
  const checked = checkScriptName(raw)
  if (!checked.ok) {
    throw new DomainError(
      NAME_REJECTION_ERROR[checked.reason],
      checked.reason === 'too-long'
        ? { field: 'name', max: SCRIPT_NAME_MAX_LENGTH }
        : { field: 'name' },
    )
  }
  return checked.value
}

const COVER_FIELDS: ReadonlyArray<readonly [field: keyof ScriptCoverDto, maxLength: number]> = [
  ['title', SCRIPT_COVER_TITLE_MAX_LENGTH],
  ['role', SCRIPT_COVER_ROLE_MAX_LENGTH],
  ['author', SCRIPT_COVER_AUTHOR_MAX_LENGTH],
  ['date', SCRIPT_COVER_DATE_MAX_LENGTH],
  ['contact', SCRIPT_COVER_CONTACT_MAX_LENGTH],
  ['draft', SCRIPT_COVER_DRAFT_MAX_LENGTH],
]

export function assertScriptCover(raw: unknown): ScriptCoverDto {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'cover', field: 'body' })
  }
  const input = raw as Record<string, unknown>
  const cover: ScriptCoverDto = {
    title: '',
    role: '',
    author: '',
    date: '',
    contact: '',
    draft: '',
  }
  for (const [field, maxLength] of COVER_FIELDS) {
    const value = input[field]
    if (typeof value !== 'string') {
      throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'cover', field })
    }
    cover[field] = assertScriptLine(value, { maxLength, allowEmpty: true }, 'cover', field)
  }
  return cover
}

export function assertScriptKind(value: unknown): ScriptKind {
  if (!isScriptKind(value)) {
    throw new DomainError('INVALID_SCRIPT_KIND', { field: 'kind' })
  }
  return value
}

function rejectionError(
  reason: ScriptTextRejection,
  resource: ScriptTextResource,
  field: string,
  maxLength: number,
): DomainError {
  return reason === 'too-long'
    ? new DomainError('SCRIPT_TEXT_TOO_LONG', { resource, field, max: maxLength })
    : new DomainError('SCRIPT_TEXT_REQUIRED', { resource, field })
}

export interface ScriptLineRule {
  maxLength: number
  allowEmpty?: boolean
}

export function assertScriptLine(
  raw: string,
  rule: ScriptLineRule,
  resource: ScriptTextResource,
  field: string,
): string {
  if (typeof raw !== 'string') {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource, field })
  }
  const checked = checkScriptLine(raw, rule)
  if (!checked.ok) {
    throw rejectionError(checked.reason, resource, field, rule.maxLength)
  }
  return checked.value
}

export interface ScriptBodyRule {
  maxLength: number
}

export function assertScriptBody(
  raw: string,
  rule: ScriptBodyRule,
  resource: ScriptTextResource,
  field: string,
): string {
  if (typeof raw !== 'string') {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource, field })
  }
  const checked = checkScriptBody(raw, rule)
  if (!checked.ok) {
    throw rejectionError(checked.reason, resource, field, rule.maxLength)
  }
  return checked.value
}

function keepSceneHeading(block: ScriptBlock, text: string): ScriptSceneHeadingParts | null {
  if (block.type !== 'scene' || block.heading === undefined) {
    return null
  }
  const parts = readSceneHeadingParts(block.heading)
  if (!parts || composeSceneHeading(parts) !== text.trim()) {
    return null
  }
  return parts
}

export function assertScriptBlocks(raw: ScriptBlock[]): ScriptBlock[] {
  if (!Array.isArray(raw)) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'scene', field: 'blocks' })
  }
  if (raw.length > SCRIPT_SCENE_BLOCK_MAX_COUNT) {
    throw new DomainError('SCRIPT_TEXT_TOO_LONG', {
      resource: 'scene',
      field: 'blocks',
      max: SCRIPT_SCENE_BLOCK_MAX_COUNT,
    })
  }

  return raw.map((block) => {
    if (!block || typeof block !== 'object' || !isScriptBlockType(block.type)) {
      throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'scene', field: 'blocks' })
    }
    if (typeof block.text !== 'string') {
      throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'scene', field: 'blocks' })
    }

    const type: ScriptBlockType = block.type
    const text = assertScriptBody(
      normalizeScriptBlockText(type, block.text),
      { maxLength: SCRIPT_BLOCK_TEXT_MAX_LENGTH },
      'scene',
      'blocks',
    )
    const id = typeof block.id === 'string' && block.id && block.id.length <= 64
      ? block.id
      : uuid7()
    const heading = keepSceneHeading(block, text)
    const characterId = typeof block.characterId === 'string' && block.characterId
      ? block.characterId
      : undefined
    const shot = type === 'shot' && isShotType(block.shot)
      ? block.shot
      : undefined

    return {
      id,
      type,
      text,
      ...(characterId
        ? { characterId }
        : {}),
      ...(heading
        ? { heading }
        : {}),
      ...(shot
        ? { shot }
        : {}),
    }
  })
}
