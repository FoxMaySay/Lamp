/**
 * Trash retention math shared by the workspace UI and the main-process purge.
 */

import { SCRIPT_TRASH_RETENTION_DAYS } from '../types/script'

const DAY_MS = 86_400_000

function trashExpiresAt(deletedAt: string): number {
  return Date.parse(deletedAt) + SCRIPT_TRASH_RETENTION_DAYS * DAY_MS
}

export function trashDaysLeft(deletedAt: string, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((trashExpiresAt(deletedAt) - now) / DAY_MS))
}

export function isTrashExpired(deletedAt: string, now: number = Date.now()): boolean {
  return trashExpiresAt(deletedAt) <= now
}
