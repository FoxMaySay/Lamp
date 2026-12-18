/**
 * Storyboard shots: they hang off a scene, so a shot belongs to a script only through its scene.
 *
 * Listing follows scene order and then shot order, which is the order the storyboard page groups by.
 */

import type {
  ScriptStoryboardCreateInput,
  ScriptStoryboardDto,
} from '@shared/types'
import type { LocalStore, ScriptRecord, ScriptStoryboardRecord } from '../data/store'
import {
  SCRIPT_DESCRIPTION_MAX_LENGTH,
  SCRIPT_STORYBOARD_TITLE_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'
import { requireScene, requireScript, sortScenes, touchScript } from './script-access'
import { assertScriptBody, assertScriptLine } from './validation'

function toDto(storyboard: ScriptStoryboardRecord): ScriptStoryboardDto {
  return {
    id: storyboard.id,
    sceneId: storyboard.sceneId,
    title: storyboard.title,
    description: storyboard.description,
    sortOrder: storyboard.sortOrder,
    createdAt: storyboard.createdAt,
    updatedAt: storyboard.updatedAt,
  }
}

function requireStoryboard(script: ScriptRecord, storyboardId: string): ScriptStoryboardRecord {
  const storyboard = script.storyboards.find(record => record.id === storyboardId)
  if (!storyboard) {
    throw new DomainError('SCRIPT_STORYBOARD_NOT_FOUND')
  }
  return storyboard
}

export async function listScriptStoryboards(
  store: LocalStore,
  scriptId: string,
  sceneId?: string,
): Promise<ScriptStoryboardDto[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  const result: ScriptStoryboardDto[] = []

  for (const scene of sortScenes(script.scenes)) {
    if (sceneId && scene.id !== sceneId) {
      continue
    }
    for (const storyboard of script.storyboards
      .filter(record => record.sceneId === scene.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))) {
      result.push(toDto(storyboard))
    }
  }

  return result
}

export async function createScriptStoryboard(
  store: LocalStore,
  scriptId: string,
  input: ScriptStoryboardCreateInput,
): Promise<ScriptStoryboardDto> {
  const title = assertScriptLine(
    input.title,
    { maxLength: SCRIPT_STORYBOARD_TITLE_MAX_LENGTH },
    'storyboard',
    'title',
  )
  const description = input.description === undefined
    ? ''
    : assertScriptBody(
        input.description,
        { maxLength: SCRIPT_DESCRIPTION_MAX_LENGTH },
        'storyboard',
        'description',
      )

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    requireScene(script, input.sceneId)
    const now = nowIso()
    const nextOrder = script.storyboards
      .filter(record => record.sceneId === input.sceneId)
      .reduce((max, record) => Math.max(max, record.sortOrder), -1) + 1
    const storyboard: ScriptStoryboardRecord = {
      id: uuid7(),
      sceneId: input.sceneId,
      title,
      description,
      sortOrder: nextOrder,
      createdAt: now,
      updatedAt: now,
    }
    touchScript(script, now)
    script.storyboards.push(storyboard)
    return toDto(storyboard)
  })
}

export async function deleteScriptStoryboard(
  store: LocalStore,
  scriptId: string,
  storyboardId: string,
): Promise<null> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const storyboard = requireStoryboard(script, storyboardId)
    script.storyboards = script.storyboards.filter(record => record.id !== storyboard.id)
    touchScript(script, nowIso())
    return null
  })
}
