/**
 * IPC registration: one channel per service entry point, every reply wrapped in ApiResult.
 *
 * Handlers never throw across the bridge: a domain failure keeps its stable name and a bug becomes
 * INTERNAL_ERROR after logging.
 */

import type {
  ApiResult,
  AppInfo,
  NoteCreateInput,
  NoteUpdateInput,
  ProfileUpdateInput,
} from '@shared/types'
import type { LocalStore } from './data/store'
import { app, ipcMain, shell } from 'electron'
import { DomainError, toApiErrorPayload } from './services/errors'
import { createNote, deleteNote, listNotes, updateNote } from './services/note'
import { getProfile, saveProfile } from './services/profile'
import { compactStorage, getStorageOverview } from './services/storage'
import { checkDesktopUpdates, getUpdateState, setAutoCheckUpdates } from './services/update'

function asInput<T>(value: unknown): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('INVALID_SETTINGS_INPUT', { field: 'body' })
  }
  return value as T
}

function handle<T>(channel: string, run: (...args: unknown[]) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<ApiResult<T>> => {
    try {
      return { ok: true, data: await run(...args) }
    }
    catch (cause) {
      return {
        ok: false,
        error: toApiErrorPayload(cause),
      }
    }
  })
}

export function registerIpcHandlers(store: LocalStore): void {
  handle<AppInfo>('app:info', () => ({
    appName: app.getName(),
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    platform: `${process.platform} ${process.arch}`,
    userData: app.getPath('userData'),
  }))

  handle<null>('shell:open-user-data', async () => {
    const userDataPath = app.getPath('userData')
    const error = await shell.openPath(userDataPath)
    if (error) {
      throw new DomainError('INTERNAL_ERROR', {
        path: userDataPath,
        cause: error,
      })
    }
    return null
  })

  handle('notes:list', () => listNotes(store))
  handle('notes:create', input => createNote(store, asInput<NoteCreateInput>(input)))
  handle('notes:update', (noteId, input) =>
    updateNote(store, String(noteId), asInput<NoteUpdateInput>(input)))
  handle('notes:delete', noteId => deleteNote(store, String(noteId)))

  handle('profile:get', () => getProfile(store))
  handle('profile:save', input => saveProfile(store, asInput<ProfileUpdateInput>(input)))

  handle('storage:overview', () => getStorageOverview(store))
  handle('storage:compact', () => compactStorage(store))

  handle('updates:state', () => getUpdateState(store))
  handle('updates:set-auto-check', enabled => setAutoCheckUpdates(store, enabled === true))
  handle('updates:check', () => checkDesktopUpdates(store))
}
