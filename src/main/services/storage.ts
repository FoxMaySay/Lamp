/**
 * Storage management: real disk usage of the database files plus a logical breakdown of stored
 * note content, and cache cleanup via WAL checkpoint + VACUUM.
 */

import type { StorageOverviewDto, StorageUsageRowDto } from '@shared/types'
import type { LocalStore } from '../data/store'
import { Buffer } from 'node:buffer'
import { statSync } from 'node:fs'

function bytesOf(value: string): number {
  return Buffer.byteLength(value, 'utf8')
}

function fileBytes(filePath: string): number {
  try {
    return statSync(filePath).size
  }
  catch {
    return 0
  }
}

export async function getStorageOverview(store: LocalStore): Promise<StorageOverviewDto> {
  const state = await store.read()
  const databasePath = store.filePath
  const databaseBytes = fileBytes(databasePath)
  const walBytes = fileBytes(`${databasePath}-wal`) + fileBytes(`${databasePath}-shm`)

  let noteBytes = 0
  for (const note of state.notes) {
    noteBytes += bytesOf(JSON.stringify({
      content: note.content,
      height: note.height,
      pinned: note.pinned,
    }))
  }

  const rows: StorageUsageRowDto[] = [
    { key: 'database', bytes: databaseBytes },
    { key: 'wal', bytes: walBytes },
    { key: 'notes', bytes: noteBytes },
  ]

  return {
    databasePath,
    noteCount: state.notes.length,
    rows,
    totalBytes: databaseBytes + walBytes,
  }
}

export async function compactStorage(store: LocalStore): Promise<StorageOverviewDto> {
  await store.compact()
  return getStorageOverview(store)
}
