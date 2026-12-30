/**
 * Settings-domain DTOs and closed sets: local creator profile, storage usage and desktop update state.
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

export const STORAGE_CATEGORIES = [
  'database',
  'wal',
  'notes',
] as const

export type StorageCategoryKey = (typeof STORAGE_CATEGORIES)[number]

export interface StorageUsageRowDto {
  key: StorageCategoryKey
  bytes: number
}

export interface StorageOverviewDto {
  databasePath: string
  noteCount: number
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
