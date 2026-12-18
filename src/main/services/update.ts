/**
 * Desktop update state for the offline build: the app version and the auto-check preference are
 * local, and "check now" verifies the bundled version only — this build never contacts an update
 * server.
 */

import type { UpdateCheckResultDto, UpdateStateDto } from '@shared/types'
import type { LocalStore } from '../data/store'
import { nowIso } from '@shared/utils/date'
import { app } from 'electron'
import { DomainError } from './errors'
import {
  PREF_UPDATE_AUTO_CHECK,
  PREF_UPDATE_LAST_CHECKED,
  readBoolPreference,
  setPreferences,
} from './preferences'

export async function getUpdateState(store: LocalStore): Promise<UpdateStateDto> {
  const state = await store.read()
  return {
    currentVersion: app.getVersion(),
    channel: 'stable',
    autoCheck: readBoolPreference(state.preferences, PREF_UPDATE_AUTO_CHECK, true),
    lastCheckedAt: state.preferences[PREF_UPDATE_LAST_CHECKED] ?? null,
  }
}

export async function setAutoCheckUpdates(store: LocalStore, enabled: boolean): Promise<UpdateStateDto> {
  if (typeof enabled !== 'boolean') {
    throw new DomainError('INVALID_SETTINGS_INPUT', { field: 'autoCheck' })
  }
  await setPreferences(store, {
    [PREF_UPDATE_AUTO_CHECK]: String(enabled),
  })
  return getUpdateState(store)
}

export async function checkDesktopUpdates(store: LocalStore): Promise<UpdateCheckResultDto> {
  const checkedAt = nowIso()
  await setPreferences(store, {
    [PREF_UPDATE_LAST_CHECKED]: checkedAt,
  })
  return {
    status: 'up-to-date',
    currentVersion: app.getVersion(),
    checkedAt,
  }
}
