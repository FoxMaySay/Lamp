/**
 * Settings-domain DTOs and closed sets for local storage, reminders and desktop updates.
 *
 * Everything here is local to the device: there is no account, cloud sync or update server. Values
 * stay in English; translated copy lives in the renderer locale bundles.
 */

export const STORAGE_CATEGORIES = [
  'database',
  'wal',
  'notes',
  'tasks',
] as const

export type StorageCategoryKey = (typeof STORAGE_CATEGORIES)[number]

export interface StorageUsageRowDto {
  key: StorageCategoryKey
  bytes: number
}

export interface StorageOverviewDto {
  databasePath: string
  noteCount: number
  taskCount: number
  rows: StorageUsageRowDto[]
  totalBytes: number
}

export interface TaskReminderSettingsDto {
  enabled: boolean
  time: string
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
