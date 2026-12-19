/**
 * Settings-domain DTOs and closed sets: local author profile, writing skills, storage usage and
 * desktop update state.
 *
 * Everything here is local to the device: there is no account, cloud sync or update server. Values
 * stay in English; translated copy lives in the renderer locale bundles.
 */

export const PROFILE_NICKNAME_MAX_LENGTH = 16
export const PROFILE_SIGNATURE_MAX_LENGTH = 60
export const PROFILE_AVATAR_MAX_LENGTH = 400_000

export const PROFILE_GENRES = [
  'short_drama',
  'suspense',
  'romance',
  'costume',
  'scifi',
  'comedy',
  'literary',
  'other',
] as const

export type ProfileGenre = (typeof PROFILE_GENRES)[number]

export const DEFAULT_PROFILE_GENRE: ProfileGenre = 'short_drama'

export function isProfileGenre(value: unknown): value is ProfileGenre {
  return typeof value === 'string' && (PROFILE_GENRES as readonly string[]).includes(value)
}

export interface ProfileDto {
  nickname: string
  signature: string
  genre: ProfileGenre
  avatar: string
  updatedAt: string | null
}

export interface ProfileUpdateInput {
  nickname: string
  signature: string
  genre: ProfileGenre
  avatar: string
}

export const SKILL_NAME_MAX_LENGTH = 24
export const SKILL_DESCRIPTION_MAX_LENGTH = 120
export const SKILL_CONTENT_MAX_LENGTH = 20_000
export const SKILL_IMPORT_RAW_MAX_LENGTH = 40_000
export const SKILL_HANDLE_MAX_LENGTH = 24
export const SKILL_ARGUMENTS_HINT_MAX_LENGTH = 120
export const SKILL_AI_PINNED_MAX = 4

export const SKILL_INVOCATIONS = ['user', 'model', 'both'] as const

export type SkillInvocation = (typeof SKILL_INVOCATIONS)[number]

export function isSkillInvocation(value: unknown): value is SkillInvocation {
  return typeof value === 'string' && (SKILL_INVOCATIONS as readonly string[]).includes(value)
}

export function resolveSkillExposure(invocation: SkillInvocation, aiExposed: boolean): boolean {
  if (invocation === 'user')
    return false
  if (invocation === 'model')
    return true
  return aiExposed
}

export function isUserInvocableSkill(skill: { enabled: boolean, invocation: SkillInvocation }): boolean {
  return skill.enabled && skill.invocation !== 'model'
}

export function isModelInvocableSkill(skill: { enabled: boolean, aiExposed: boolean, invocation: SkillInvocation }): boolean {
  return skill.enabled && skill.aiExposed && skill.invocation !== 'user'
}

export const SKILL_CATEGORIES = [
  'structure',
  'character',
  'dialogue',
  'pacing',
  'storyboard',
  'outline',
  'genre',
  'craft',
] as const

export type SkillCategory = (typeof SKILL_CATEGORIES)[number]

export const DEFAULT_SKILL_CATEGORY: SkillCategory = 'craft'

export function isSkillCategory(value: unknown): value is SkillCategory {
  return typeof value === 'string' && (SKILL_CATEGORIES as readonly string[]).includes(value)
}

export const SKILL_SOURCES = ['builtin', 'created', 'imported'] as const

export type SkillSource = (typeof SKILL_SOURCES)[number]

export interface SkillDto {
  id: string
  name: string
  description: string
  category: SkillCategory
  content: string
  enabled: boolean
  source: SkillSource
  isCore: boolean
  contentHash: string
  handle: string
  aiExposed: boolean
  aiPinned: boolean
  argumentsHint: string
  invocation: SkillInvocation
  scope: string
  createdAt: string
  updatedAt: string
}

export interface SkillCatalogEntryDto {
  catalogId: string
  name: string
  description: string
  category: SkillCategory
  content: string
  tags: string[]
  isCore: boolean
  installed: boolean
}

export interface SkillsOverviewDto {
  installed: SkillDto[]
  catalog: SkillCatalogEntryDto[]
}

export interface SkillCreateInput {
  name: string
  description: string
  category: SkillCategory
  content: string
  handle?: string
  aiExposed?: boolean
  aiPinned?: boolean
  argumentsHint?: string
  invocation?: SkillInvocation
}

export interface SkillUpdateInput {
  name?: string
  description?: string
  category?: SkillCategory
  content?: string
  handle?: string
  aiExposed?: boolean
  aiPinned?: boolean
  argumentsHint?: string
  invocation?: SkillInvocation
}

export interface SkillImportInput extends SkillCreateInput {
  fileName: string
}

export interface AiLegacySkillInput {
  id: string
  label: string
  handle: string
  prompt: string
  pinned: boolean
}

export interface SkillsImportAiLegacyInput {
  skills: AiLegacySkillInput[]
}

export const STORAGE_CATEGORIES = [
  'database',
  'wal',
  'scripts',
  'scenes',
  'outline',
  'characters',
  'storyboards',
] as const

export type StorageCategoryKey = (typeof STORAGE_CATEGORIES)[number]

export interface StorageUsageRowDto {
  key: StorageCategoryKey
  bytes: number
}

export interface StorageOverviewDto {
  databasePath: string
  scriptCount: number
  rows: StorageUsageRowDto[]
  totalBytes: number
}

export interface UpdateStateDto {
  currentVersion: string
  channel: 'stable'
  autoCheck: boolean
  lastCheckedAt: string | null
}

export interface UpdateCheckResultDto {
  status: 'up-to-date'
  currentVersion: string
  checkedAt: string
}
