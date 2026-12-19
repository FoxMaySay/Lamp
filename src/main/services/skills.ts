/**
 * Unified skill library: installed writing/AI skills, the offline catalog, creation, update and
 * local Markdown import.
 *
 * Core skills (bundled in shared/skills/catalog.ts) are seeded by the store and can be neither
 * disabled nor removed. Catalog installs use the deterministic id `catalog:<catalogId>`, so
 * "installed" is a lookup rather than a second flag. AI chat skills live in the same table and are
 * addressed by a unique case-insensitive handle; the legacy localStorage AI skill list is imported
 * once through `importLegacyAiSkills`. There is no network: browsing only filters the bundled catalog.
 */

import type {
  AiLegacySkillInput,
  SkillCatalogEntryDto,
  SkillCreateInput,
  SkillDto,
  SkillImportInput,
  SkillInvocation,
  SkillsOverviewDto,
  SkillUpdateInput,
} from '@shared/types'
import type { LocalStore, SkillRecord } from '../data/store'
import { SKILL_CATALOG_SEEDS } from '@shared/skills/catalog'
import {
  isSkillCategory,
  isSkillInvocation,
  resolveSkillExposure,
  SKILL_AI_PINNED_MAX,
  SKILL_ARGUMENTS_HINT_MAX_LENGTH,
  SKILL_CONTENT_MAX_LENGTH,
  SKILL_DESCRIPTION_MAX_LENGTH,
  SKILL_HANDLE_MAX_LENGTH,
  SKILL_NAME_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import {
  deriveSkillHandle,
  isValidSkillHandle,
  normalizeSkillHandle,
  uniqueSkillHandle,
} from '@shared/utils/skill-handle'
import { uuid7 } from '@shared/utils/uuid7'
import { sha256Hex } from '../data/store'
import { DomainError } from './errors'

export const CATALOG_SKILL_ID_PREFIX = 'catalog:'

const LEGACY_AI_DEFAULT_IDS = new Set([
  'continue-scene',
  'rewrite-selection',
  'add-dialogue',
  'check-format',
])
const LEGACY_AI_SKILLS_MAX = 64

function catalogSkillId(catalogId: string): string {
  return `${CATALOG_SKILL_ID_PREFIX}${catalogId}`
}

function toDto(record: SkillRecord): SkillDto {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    category: record.category,
    content: record.content,
    enabled: record.enabled,
    source: record.source,
    isCore: record.isCore,
    contentHash: record.contentHash,
    handle: record.handle,
    aiExposed: record.aiExposed,
    aiPinned: record.aiPinned,
    argumentsHint: record.argumentsHint,
    invocation: record.invocation,
    scope: record.scope,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

interface ValidatedSkillFields {
  name: string
  description: string
  category: SkillRecord['category']
  content: string
  handle: string
  aiExposed: boolean
  aiPinned: boolean
  argumentsHint: string
  invocation: SkillInvocation
}

function validateHandle(raw: unknown): string {
  if (typeof raw !== 'string')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'handle' })
  const handle = normalizeSkillHandle(raw)
  if (!handle)
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'handle' })
  if (!isValidSkillHandle(handle))
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'handle', max: SKILL_HANDLE_MAX_LENGTH })
  return handle
}

function validateArgumentsHint(raw: unknown): string {
  if (raw === undefined || raw === null)
    return ''
  if (typeof raw !== 'string')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'argumentsHint' })
  const hint = raw.trim()
  if (hint.length > SKILL_ARGUMENTS_HINT_MAX_LENGTH)
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'argumentsHint', max: SKILL_ARGUMENTS_HINT_MAX_LENGTH })
  return hint
}

function validateInvocation(raw: unknown): SkillInvocation {
  if (raw === undefined || raw === null)
    return 'both'
  if (!isSkillInvocation(raw))
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'invocation' })
  return raw
}

interface BaseSkillFields {
  name: string
  description: string
  category: SkillRecord['category']
  content: string
}

function validateBaseFields(input: SkillCreateInput): BaseSkillFields {
  if (!input || typeof input !== 'object') {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'body' })
  }
  if (typeof input.name !== 'string') {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'name' })
  }
  const name = input.name.trim()
  if (!name) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'name' })
  }
  if (name.length > SKILL_NAME_MAX_LENGTH) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'name', max: SKILL_NAME_MAX_LENGTH })
  }
  if (input.description !== undefined && typeof input.description !== 'string') {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'description' })
  }
  const description = (input.description ?? '').trim()
  if (description.length > SKILL_DESCRIPTION_MAX_LENGTH) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'description', max: SKILL_DESCRIPTION_MAX_LENGTH })
  }
  if (!isSkillCategory(input.category)) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'category' })
  }
  if (typeof input.content !== 'string') {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'content' })
  }
  const content = input.content.trim()
  if (!content) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'content' })
  }
  if (content.length > SKILL_CONTENT_MAX_LENGTH) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'content', max: SKILL_CONTENT_MAX_LENGTH })
  }
  return {
    name,
    description,
    category: input.category,
    content,
  }
}

function validateSkillFields(input: SkillCreateInput, state: { skills: SkillRecord[] }): ValidatedSkillFields {
  const base = validateBaseFields(input)
  const usedHandles = new Set(state.skills.map(skill => skill.handle.toLowerCase()).filter(Boolean))
  const handle = input.handle === undefined
    ? uniqueSkillHandle(deriveSkillHandle(base.name, base.name), usedHandles)
    : validateHandle(input.handle)
  if (input.aiExposed !== undefined && typeof input.aiExposed !== 'boolean')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'aiExposed' })
  if (input.aiPinned !== undefined && typeof input.aiPinned !== 'boolean')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'aiPinned' })
  const invocation = validateInvocation(input.invocation)
  return {
    ...base,
    handle,
    aiExposed: resolveSkillExposure(invocation, input.aiExposed ?? false),
    aiPinned: input.aiPinned ?? false,
    argumentsHint: validateArgumentsHint(input.argumentsHint),
    invocation,
  }
}

function assertUniqueName(state: { skills: SkillRecord[] }, name: string, ignoreId?: string): void {
  const lowered = name.toLowerCase()
  if (state.skills.some(skill => skill.id !== ignoreId && skill.name.toLowerCase() === lowered)) {
    throw new DomainError('SKILL_NAME_CONFLICT', { name })
  }
}

function assertUniqueHandle(state: { skills: SkillRecord[] }, handle: string, ignoreId?: string): void {
  const lowered = handle.toLowerCase()
  if (state.skills.some(skill => skill.id !== ignoreId && skill.handle.toLowerCase() === lowered)) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'handle' })
  }
}

function assertPinLimit(state: { skills: SkillRecord[] }, aiPinned: boolean, ignoreId?: string): void {
  if (!aiPinned)
    return
  const pinned = state.skills.filter(skill => skill.id !== ignoreId && skill.aiPinned).length
  if (pinned >= SKILL_AI_PINNED_MAX)
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'aiPinned', max: SKILL_AI_PINNED_MAX })
}

function toCatalogEntry(seed: typeof SKILL_CATALOG_SEEDS[number], installedIds: Set<string>): SkillCatalogEntryDto {
  return {
    catalogId: seed.catalogId,
    name: seed.name,
    description: seed.description,
    category: seed.category,
    content: seed.content,
    tags: seed.tags,
    isCore: seed.isCore,
    installed: installedIds.has(catalogSkillId(seed.catalogId)),
  }
}

export async function getSkillsOverview(store: LocalStore): Promise<SkillsOverviewDto> {
  const state = await store.read()
  const installedIds = new Set(state.skills.map(skill => skill.id))
  return {
    installed: state.skills.map(toDto),
    catalog: SKILL_CATALOG_SEEDS.map(seed => toCatalogEntry(seed, installedIds)),
  }
}

export async function setSkillEnabled(
  store: LocalStore,
  skillId: string,
  enabled: boolean,
): Promise<SkillDto> {
  if (typeof enabled !== 'boolean') {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'enabled' })
  }
  return store.update((state) => {
    const skill = state.skills.find(record => record.id === skillId)
    if (!skill) {
      throw new DomainError('SKILL_NOT_FOUND', { skillId })
    }
    if (skill.isCore && !enabled) {
      throw new DomainError('SKILL_CORE_PROTECTED', { skillId })
    }
    skill.enabled = enabled
    skill.updatedAt = nowIso()
    return toDto(skill)
  })
}

export async function installCatalogSkill(store: LocalStore, catalogId: string): Promise<SkillDto> {
  if (typeof catalogId !== 'string') {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'catalogId' })
  }
  const seed = SKILL_CATALOG_SEEDS.find(item => item.catalogId === catalogId)
  if (!seed) {
    throw new DomainError('SKILL_NOT_FOUND', { catalogId })
  }
  const id = catalogSkillId(seed.catalogId)
  return store.update((state) => {
    const existing = state.skills.find(skill => skill.id === id)
    if (existing) {
      return toDto(existing)
    }
    assertUniqueName(state, seed.name)
    assertUniqueHandle(state, seed.catalogId)
    const now = nowIso()
    const record: SkillRecord = {
      id,
      name: seed.name,
      description: seed.description,
      category: seed.category,
      content: seed.content,
      enabled: true,
      source: 'builtin',
      isCore: seed.isCore,
      contentHash: sha256Hex(seed.content),
      handle: seed.catalogId,
      aiExposed: false,
      aiPinned: false,
      argumentsHint: '',
      invocation: 'both',
      scope: 'global',
      createdAt: now,
      updatedAt: now,
    }
    state.skills.push(record)
    return toDto(record)
  })
}

export async function createSkill(store: LocalStore, input: SkillCreateInput): Promise<SkillDto> {
  return store.update((state) => {
    const fields = validateSkillFields(input, state)
    assertUniqueName(state, fields.name)
    assertUniqueHandle(state, fields.handle)
    assertPinLimit(state, fields.aiPinned)
    const now = nowIso()
    const record: SkillRecord = {
      id: uuid7(),
      name: fields.name,
      description: fields.description,
      category: fields.category,
      content: fields.content,
      enabled: true,
      source: 'created',
      isCore: false,
      contentHash: sha256Hex(fields.content),
      handle: fields.handle,
      aiExposed: fields.aiExposed,
      aiPinned: fields.aiPinned,
      argumentsHint: fields.argumentsHint,
      invocation: fields.invocation,
      scope: 'global',
      createdAt: now,
      updatedAt: now,
    }
    state.skills.push(record)
    return toDto(record)
  })
}

function validateUpdateInputTypes(input: SkillUpdateInput): void {
  if (!input || typeof input !== 'object')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'body' })
  if (input.name !== undefined && typeof input.name !== 'string')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'name' })
  if (input.description !== undefined && typeof input.description !== 'string')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'description' })
  if (input.content !== undefined && typeof input.content !== 'string')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'content' })
  if (input.category !== undefined && !isSkillCategory(input.category))
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'category' })
  if (input.aiExposed !== undefined && typeof input.aiExposed !== 'boolean')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'aiExposed' })
  if (input.aiPinned !== undefined && typeof input.aiPinned !== 'boolean')
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'aiPinned' })
  if (input.invocation !== undefined && !isSkillInvocation(input.invocation))
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'invocation' })
}

function validateUpdateFields(input: SkillUpdateInput, skill: SkillRecord): ValidatedSkillFields {
  const base = validateBaseFields({
    name: input.name ?? skill.name,
    description: input.description ?? skill.description,
    category: input.category ?? skill.category,
    content: input.content ?? skill.content,
  })
  const handle = input.handle === undefined
    ? skill.handle
    : validateHandle(input.handle)
  const invocation = input.invocation ?? skill.invocation
  return {
    ...base,
    handle,
    aiExposed: resolveSkillExposure(invocation, input.aiExposed ?? skill.aiExposed),
    aiPinned: input.aiPinned ?? skill.aiPinned,
    argumentsHint: input.argumentsHint === undefined
      ? skill.argumentsHint
      : validateArgumentsHint(input.argumentsHint),
    invocation,
  }
}

export async function updateSkill(store: LocalStore, skillId: string, input: SkillUpdateInput): Promise<SkillDto> {
  validateUpdateInputTypes(input)
  return store.update((state) => {
    const skill = state.skills.find(record => record.id === skillId)
    if (!skill)
      throw new DomainError('SKILL_NOT_FOUND', { skillId })
    const fields = validateUpdateFields(input, skill)
    if (skill.isCore && (
      fields.name !== skill.name
      || fields.description !== skill.description
      || fields.category !== skill.category
      || fields.content !== skill.content
      || fields.handle !== skill.handle
    )) {
      throw new DomainError('SKILL_CORE_PROTECTED', { skillId })
    }

    assertUniqueName(state, fields.name, skill.id)
    assertUniqueHandle(state, fields.handle, skill.id)
    assertPinLimit(state, fields.aiPinned && !skill.aiPinned, skill.id)

    skill.name = fields.name
    skill.description = fields.description
    skill.category = fields.category
    skill.content = fields.content
    skill.contentHash = sha256Hex(fields.content)
    skill.handle = fields.handle
    skill.aiExposed = fields.aiExposed
    skill.aiPinned = fields.aiPinned
    skill.argumentsHint = fields.argumentsHint
    skill.invocation = fields.invocation
    skill.updatedAt = nowIso()
    return toDto(skill)
  })
}

export async function importSkill(store: LocalStore, input: SkillImportInput): Promise<SkillDto> {
  if (typeof input.fileName !== 'string' || !input.fileName.trim()) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'fileName' })
  }
  return store.update((state) => {
    const fields = validateSkillFields(input, state)
    assertUniqueName(state, fields.name)
    assertUniqueHandle(state, fields.handle)
    assertPinLimit(state, fields.aiPinned)
    const now = nowIso()
    const record: SkillRecord = {
      id: uuid7(),
      name: fields.name,
      description: fields.description,
      category: fields.category,
      content: fields.content,
      enabled: true,
      source: 'imported',
      isCore: false,
      contentHash: sha256Hex(fields.content),
      handle: fields.handle,
      aiExposed: fields.aiExposed,
      aiPinned: fields.aiPinned,
      argumentsHint: fields.argumentsHint,
      invocation: fields.invocation,
      scope: 'global',
      createdAt: now,
      updatedAt: now,
    }
    state.skills.push(record)
    return toDto(record)
  })
}

function applyLegacyDefaultSkillEdits(shop: { skills: SkillRecord[] }, items: AiLegacySkillInput[], now: string): void {
  const skillsById = new Map(shop.skills.map(skill => [skill.id, skill] as const))
  const usedNames = new Set(shop.skills.map(skill => skill.name.toLowerCase()))
  const usedHandles = new Set(shop.skills.map(skill => skill.handle.toLowerCase()))
  for (const item of items) {
    if (!LEGACY_AI_DEFAULT_IDS.has(item.id))
      continue
    const target = skillsById.get(`ai-default:${item.id}`)
    if (!target)
      continue
    const name = item.label.trim().slice(0, SKILL_NAME_MAX_LENGTH).trim()
    if (name && name.toLowerCase() !== target.name.toLowerCase() && !usedNames.has(name.toLowerCase())) {
      usedNames.delete(target.name.toLowerCase())
      usedNames.add(name.toLowerCase())
      target.name = name
    }
    const content = item.prompt.trim().slice(0, SKILL_CONTENT_MAX_LENGTH).trim()
    if (content && content !== target.content) {
      target.content = content
      target.contentHash = sha256Hex(content)
    }
    const handle = normalizeSkillHandle(item.handle)
    if (isValidSkillHandle(handle) && handle.toLowerCase() !== target.handle.toLowerCase()) {
      if (!usedHandles.has(handle.toLowerCase())) {
        usedHandles.delete(target.handle.toLowerCase())
        usedHandles.add(handle.toLowerCase())
        target.handle = handle
      }
    }
    if (target.aiPinned !== item.pinned) {
      target.aiPinned = item.pinned
      target.updatedAt = now
    }
  }
}

function appendLegacyCustomSkills(shop: { skills: SkillRecord[] }, items: AiLegacySkillInput[], now: string): void {
  const usedNames = new Set(shop.skills.map(skill => skill.name.toLowerCase()))
  const usedHandles = new Set(shop.skills.map(skill => skill.handle.toLowerCase()))
  let pinnedCount = shop.skills.filter(skill => skill.aiPinned).length
  for (const item of items.slice(0, LEGACY_AI_SKILLS_MAX)) {
    if (LEGACY_AI_DEFAULT_IDS.has(item.id) || item.id.startsWith('ai-default:'))
      continue
    const name = item.label.trim().slice(0, SKILL_NAME_MAX_LENGTH).trim()
    const content = item.prompt.trim().slice(0, SKILL_CONTENT_MAX_LENGTH).trim()
    if (!name || !content || usedNames.has(name.toLowerCase()))
      continue
    const rawHandle = normalizeSkillHandle(item.handle)
    const candidate = isValidSkillHandle(rawHandle)
      ? rawHandle
      : deriveSkillHandle(name, name)
    let handle = candidate
    if (usedHandles.has(handle.toLowerCase()))
      handle = uniqueSkillHandle(handle, usedHandles)
    else
      usedHandles.add(handle.toLowerCase())
    const pinned = item.pinned && pinnedCount < SKILL_AI_PINNED_MAX
    if (pinned)
      pinnedCount += 1
    usedNames.add(name.toLowerCase())
    shop.skills.push({
      id: uuid7(),
      name,
      description: '',
      category: 'craft',
      content,
      enabled: true,
      source: 'created',
      isCore: false,
      contentHash: sha256Hex(content),
      handle,
      aiExposed: true,
      aiPinned: pinned,
      argumentsHint: '',
      invocation: 'both',
      scope: 'global',
      createdAt: now,
      updatedAt: now,
    })
  }
}

export async function importLegacyAiSkills(store: LocalStore, items: AiLegacySkillInput[]): Promise<null> {
  if (items.length === 0)
    return null
  return store.update((state) => {
    const now = nowIso()
    applyLegacyDefaultSkillEdits(state, items, now)
    appendLegacyCustomSkills(state, items, now)
    return null
  })
}

export async function removeSkill(store: LocalStore, skillId: string): Promise<null> {
  return store.update((state) => {
    const index = state.skills.findIndex(record => record.id === skillId)
    if (index < 0) {
      throw new DomainError('SKILL_NOT_FOUND', { skillId })
    }
    if (state.skills[index].isCore) {
      throw new DomainError('SKILL_CORE_PROTECTED', { skillId })
    }
    state.skills.splice(index, 1)
    return null
  })
}
