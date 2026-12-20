/**
 * Script-domain DTOs, closed sets and length limits.
 *
 * Chinese labels belong to the language packs only; every stored value and IPC payload uses the
 * English values here, so renaming copy never touches data. Storyboards hang off a scene, so the
 * DTO carries `sceneId` rather than `scriptId`.
 */

export const SCRIPT_KINDS = [
  'SHORT_DRAMA',
  'SERIES',
  'SHORT_STORY',
  'LONG_FORM',
] as const

export type ScriptKind = (typeof SCRIPT_KINDS)[number]

export const DEFAULT_SCRIPT_KIND: ScriptKind = 'SHORT_DRAMA'

export const SCRIPT_FORMATS = ['chinese', 'american'] as const

export type ScriptFormat = (typeof SCRIPT_FORMATS)[number]

export function isScriptFormat(value: unknown): value is ScriptFormat {
  return typeof value === 'string' && (SCRIPT_FORMATS as readonly string[]).includes(value)
}

export const SCRIPT_NAME_MAX_LENGTH = 20
export const SCRIPT_SCENE_TITLE_MAX_LENGTH = 80
export const SCRIPT_SCENE_LOCATION_MAX_LENGTH = 80
export const SCRIPT_ENTITY_NAME_MAX_LENGTH = 40
export const SCRIPT_STORYBOARD_TITLE_MAX_LENGTH = 80
export const SCRIPT_SCENE_CONTENT_MAX_LENGTH = 200_000
export const SCRIPT_BLOCK_TEXT_MAX_LENGTH = 2_000
export const SCRIPT_SCENE_BLOCK_MAX_COUNT = 2_000
export const SCRIPT_OUTLINE_MAX_LENGTH = 100_000
export const SCRIPT_WORLDVIEW_MAX_LENGTH = 100_000
export const SCRIPT_DESCRIPTION_MAX_LENGTH = 2_000
export const SCRIPT_SPEECH_STYLE_MAX_LENGTH = 2_000
export const SCRIPT_RELATION_LABEL_MAX_LENGTH = 40
export const SCRIPT_RELATION_NOTE_MAX_LENGTH = 500
export const SCRIPT_CHARACTER_IMAGE_MAX_LENGTH = 400_000
export const SCRIPT_WATERMARK_MAX_LENGTH = 40
export const SCRIPT_TRASH_RETENTION_DAYS = 30
export const SCRIPT_COVER_TITLE_MAX_LENGTH = 60
export const SCRIPT_COVER_ROLE_MAX_LENGTH = 20
export const SCRIPT_COVER_AUTHOR_MAX_LENGTH = 40
export const SCRIPT_COVER_DATE_MAX_LENGTH = 40
export const SCRIPT_COVER_CONTACT_MAX_LENGTH = 100
export const SCRIPT_COVER_DRAFT_MAX_LENGTH = 60

export const SCRIPT_BLOCK_TYPES = [
  'scene',
  'action',
  'character',
  'dialogue',
  'transition',
  'note',
  'shot',
  'sound',
  'subtitle',
] as const

export type ScriptBlockType = (typeof SCRIPT_BLOCK_TYPES)[number]

export const SHOT_TYPES = [
  'extreme-wide',
  'wide',
  'full',
  'medium',
  'medium-close',
  'close',
  'close-up',
  'extreme-close-up',
  'over-shoulder',
  'reverse',
  'pov',
  'low-angle',
  'high-angle',
] as const

export type ShotType = (typeof SHOT_TYPES)[number]

export function isShotType(value: unknown): value is ShotType {
  return typeof value === 'string' && (SHOT_TYPES as readonly string[]).includes(value)
}

export interface ScriptSceneHeadingParts {
  number: string
  shot: string
  place: string
  time: string
}

export interface ScriptBlock {
  id: string
  type: ScriptBlockType
  text: string
  characterId?: string
  heading?: ScriptSceneHeadingParts
  plain?: boolean
  shot?: ShotType
}

export function isScriptBlockType(value: unknown): value is ScriptBlockType {
  return typeof value === 'string' && (SCRIPT_BLOCK_TYPES as readonly string[]).includes(value)
}

export function isScriptKind(value: unknown): value is ScriptKind {
  return typeof value === 'string' && (SCRIPT_KINDS as readonly string[]).includes(value)
}

export interface ScriptDto {
  id: string
  name: string
  kind: ScriptKind
  isStarred: boolean
  archivedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ScriptListDto extends ScriptDto {
  sceneCount: number
  scriptChars: number
}

export interface ScriptCreateInput {
  name: string
  kind: ScriptKind
}

export interface ScriptCoverDto {
  title: string
  role: string
  author: string
  date: string
  contact: string
  draft: string
}

export function isScriptCoverDto(value: unknown): value is ScriptCoverDto {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return false
  const cover = value as Record<string, unknown>
  return [
    'title',
    'time',
    'role',
    'author',
    'date',
    'contact',
    'draft',
  ]
    .every(field => typeof cover[field] === 'string')
}

export interface ScriptUpdateInput {
  name?: string
  isStarred?: boolean
  archived?: boolean
  cover?: ScriptCoverDto
}

export interface ScriptStatsDto {
  outlineChars: number
  characterCount: number
  dialogueCount: number
  sceneCount: number
  sceneBlockCount: number
  locationCount: number
  storyboardCount: number
  scriptChars: number
}

export interface ScriptSceneSummaryDto {
  id: string
  title: string
  location: string
  sortOrder: number
  contentChars: number
}

export interface ScriptDetailDto {
  id: string
  name: string
  kind: ScriptKind
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  stats: ScriptStatsDto
  scenes: ScriptSceneSummaryDto[]
  cover: ScriptCoverDto | null
}

export interface ScriptOutlineDto {
  content: string
  charCount: number
  updatedAt: string | null
}

export interface ScriptOutlineUpdateInput {
  content: string
}

export interface ScriptWorldviewDto {
  content: string
  charCount: number
  updatedAt: string | null
}

export interface ScriptWorldviewUpdateInput {
  content: string
}

export interface ScriptLocationDto {
  id: string
  scriptId: string
  name: string
  description: string
  sceneCount: number
  createdAt: string
  updatedAt: string
}

export interface ScriptLocationUpdateInput {
  description: string
}

export interface ScriptSceneDto {
  id: string
  scriptId: string
  title: string
  location: string
  content: string
  blocks: ScriptBlock[]
  contentChars: number
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface ScriptSceneCreateInput {
  title: string
  location?: string
}

export interface ScriptSceneUpdateInput {
  title?: string
  location?: string
  blocks?: ScriptBlock[]
  content?: string
}

export interface ScriptSceneReorderInput {
  sceneIds: string[]
}

export interface ScriptCharacterDto {
  id: string
  scriptId: string
  name: string
  description: string
  speechStyle: string
  image: string
  appearanceCount: number
  dialogueCount: number
  createdAt: string
  updatedAt: string
}

export interface ScriptCharacterCreateInput {
  name: string
  description?: string
}

export interface ScriptCharacterUpdateInput {
  name?: string
  description?: string
  speechStyle?: string
  image?: string
}

export interface ScriptCharacterRelationDto {
  id: string
  scriptId: string
  fromCharacterId: string
  toCharacterId: string
  relation: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface ScriptCharacterRelationInput {
  id?: string
  fromCharacterId: string
  toCharacterId: string
  relation: string
  note?: string
}

export interface ScriptCharacterAppearanceDto {
  sceneId: string
  title: string
  location: string
  sceneNumber: number
  dialogueCount: number
}

export interface ScriptCharacterLinkedSceneDto {
  id: string
  title: string
}

export interface ScriptCharacterRosterEntry {
  name: string
  characterId: string | null
  dialogueCount: number
}

export interface ScriptStoryboardDto {
  id: string
  sceneId: string
  title: string
  description: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface ScriptStoryboardCreateInput {
  sceneId: string
  title: string
  description?: string
}

export type ScriptExportFormat = 'markdown' | 'html'

export interface ScriptExportInput {
  format: ScriptExportFormat
  sceneIds: string[]
  watermark: string
  scriptFormat?: ScriptFormat
}

export interface ScriptExportDocument {
  name: string
  sceneCount: number
}

export type ScriptExportDto = (
  | (ScriptExportDocument & { format: 'markdown', markdown: string })
  | (ScriptExportDocument & { format: 'html', html: string })
)
