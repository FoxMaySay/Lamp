/**
 * Storage management: real disk usage of the database files plus a logical breakdown of stored
 * script content, and cache cleanup via WAL checkpoint + VACUUM.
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

  let scriptBytes = 0
  let sceneBytes = 0
  let outlineBytes = 0
  let characterBytes = 0
  let storyboardBytes = 0

  for (const script of state.scripts) {
    scriptBytes += bytesOf(JSON.stringify({
      id: script.id,
      name: script.name,
      kind: script.kind,
      isStarred: script.isStarred,
      archivedAt: script.archivedAt,
      createdAt: script.createdAt,
      updatedAt: script.updatedAt,
    }))
    outlineBytes += bytesOf(script.outline?.content ?? '')
    characterBytes += bytesOf(JSON.stringify(script.characters))
    storyboardBytes += bytesOf(JSON.stringify(script.storyboards))
    for (const scene of script.scenes) {
      sceneBytes += bytesOf(JSON.stringify({
        title: scene.title,
        location: scene.location,
        blocks: scene.blocks,
        content: scene.content,
      }))
    }
  }

  const rows: StorageUsageRowDto[] = [
    { key: 'database', bytes: databaseBytes },
    { key: 'wal', bytes: walBytes },
    { key: 'scripts', bytes: scriptBytes },
    { key: 'scenes', bytes: sceneBytes },
    { key: 'outline', bytes: outlineBytes },
    { key: 'characters', bytes: characterBytes },
    { key: 'storyboards', bytes: storyboardBytes },
  ]

  return {
    databasePath,
    scriptCount: state.scripts.length,
    rows,
    totalBytes: databaseBytes + walBytes,
  }
}

export async function compactStorage(store: LocalStore): Promise<StorageOverviewDto> {
  await store.compact()
  return getStorageOverview(store)
}
