/**
 * Writing-skill library: installed skills, the offline catalog, creation and local Markdown import.
 *
 * Core skills (bundled in shared/skills/catalog.ts) are seeded by the store and can be neither
 * disabled nor removed. Catalog installs use the deterministic id `catalog:<catalogId>`, so
 * "installed" is a lookup rather than a second flag. There is no network: browsing only filters
 * the bundled catalog.
 */

import type {
  SkillCatalogEntryDto,
  SkillCreateInput,
  SkillDto,
  SkillImportInput,
  SkillsOverviewDto,
} from '@shared/types'
import type { LocalStore, SkillRecord } from '../data/store'
import { SKILL_CATALOG_SEEDS } from '@shared/skills/catalog'
import {
  isSkillCategory,
  SKILL_CONTENT_MAX_LENGTH,
  SKILL_DESCRIPTION_MAX_LENGTH,
  SKILL_NAME_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { uuid7 } from '@shared/utils/uuid7'
import { sha256Hex } from '../data/store'
import { DomainError } from './errors'

export const CATALOG_SKILL_ID_PREFIX = 'catalog:'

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
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

interface ValidatedSkillFields {
  name: string
  description: string
  category: SkillRecord['category']
  content: string
}

function validateSkillFields(input: SkillCreateInput): ValidatedSkillFields {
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

function assertUniqueName(state: { skills: SkillRecord[] }, name: string, ignoreId?: string): void {
  const lowered = name.toLowerCase()
  if (state.skills.some(skill => skill.id !== ignoreId && skill.name.toLowerCase() === lowered)) {
    throw new DomainError('SKILL_NAME_CONFLICT', { name })
  }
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
      createdAt: now,
      updatedAt: now,
    }
    state.skills.push(record)
    return toDto(record)
  })
}

export async function createSkill(store: LocalStore, input: SkillCreateInput): Promise<SkillDto> {
  const fields = validateSkillFields(input)
  return store.update((state) => {
    assertUniqueName(state, fields.name)
    const now = nowIso()
    const record: SkillRecord = {
      id: uuid7(),
      ...fields,
      enabled: true,
      source: 'created',
      isCore: false,
      contentHash: sha256Hex(fields.content),
      createdAt: now,
      updatedAt: now,
    }
    state.skills.push(record)
    return toDto(record)
  })
}

export async function importSkill(store: LocalStore, input: SkillImportInput): Promise<SkillDto> {
  const fields = validateSkillFields(input)
  if (typeof input.fileName !== 'string' || !input.fileName.trim()) {
    throw new DomainError('INVALID_SKILL_INPUT', { field: 'fileName' })
  }
  return store.update((state) => {
    assertUniqueName(state, fields.name)
    const now = nowIso()
    const record: SkillRecord = {
      id: uuid7(),
      ...fields,
      enabled: true,
      source: 'imported',
      isCore: false,
      contentHash: sha256Hex(fields.content),
      createdAt: now,
      updatedAt: now,
    }
    state.skills.push(record)
    return toDto(record)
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
