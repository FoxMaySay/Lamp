/**
 * Script CRUD and the aggregated workbench detail query.
 *
 * Detail is computed from the single stored record: scene count, location set, storyboard total and
 * body characters all derive from the same arrays the sub-pages read, so the numbers cannot drift.
 */

import type {
  ScriptCreateInput,
  ScriptDetailDto,
  ScriptDto,
  ScriptListDto,
  ScriptSceneSummaryDto,
  ScriptStatsDto,
  ScriptUpdateInput,
} from '@shared/types'
import type { LocalStore, ScriptRecord } from '../data/store'
import { nowIso } from '@shared/utils/date'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'
import { requireScript, sortScenes, touchScript } from './script-access'
import { assertScriptKind, assertScriptName } from './validation'

function toScriptDto(script: ScriptRecord): ScriptDto {
  return {
    id: script.id,
    name: script.name,
    kind: script.kind,
    isStarred: script.isStarred,
    archivedAt: script.archivedAt,
    createdAt: script.createdAt,
    updatedAt: script.updatedAt,
  }
}

function toSceneSummary(scene: ScriptRecord['scenes'][number]): ScriptSceneSummaryDto {
  return {
    id: scene.id,
    title: scene.title,
    location: scene.location,
    sortOrder: scene.sortOrder,
    contentChars: scene.contentChars,
  }
}

function toStats(script: ScriptRecord): ScriptStatsDto {
  return {
    outlineChars: script.outline?.contentChars ?? 0,
    characterCount: script.characters.length,
    propCount: script.props.length,
    sceneCount: script.scenes.length,
    locationCount: new Set(
      script.scenes
        .map(scene => scene.location.trim())
        .filter(Boolean),
    ).size,
    storyboardCount: script.storyboards.length,
    scriptChars: script.scenes.reduce((total, scene) => total + scene.contentChars, 0),
  }
}

export async function listScripts(store: LocalStore): Promise<ScriptListDto[]> {
  const state = await store.read()
  return [...state.scripts]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id))
    .map(script => ({
      ...toScriptDto(script),
      sceneCount: script.scenes.length,
      scriptChars: script.scenes.reduce((total, scene) => total + scene.contentChars, 0),
    }))
}

export async function getScriptDetail(store: LocalStore, scriptId: string): Promise<ScriptDetailDto> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  return {
    id: script.id,
    name: script.name,
    kind: script.kind,
    createdAt: script.createdAt,
    updatedAt: script.updatedAt,
    stats: toStats(script),
    scenes: sortScenes(script.scenes).map(toSceneSummary),
  }
}

export async function createScript(store: LocalStore, input: ScriptCreateInput): Promise<ScriptDto> {
  const name = assertScriptName(input.name)
  const kind = assertScriptKind(input.kind)

  return store.update((state) => {
    const now = nowIso()
    const script: ScriptRecord = {
      id: uuid7(),
      name,
      kind,
      isStarred: false,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      outline: null,
      characters: [],
      props: [],
      storyboards: [],
      scenes: [],
    }
    state.scripts.push(script)
    return toScriptDto(script)
  })
}

export async function updateScript(
  store: LocalStore,
  scriptId: string,
  input: ScriptUpdateInput,
): Promise<ScriptDto> {
  if (input.isStarred !== undefined && typeof input.isStarred !== 'boolean') {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'script', field: 'isStarred' })
  }
  if (input.archived !== undefined && typeof input.archived !== 'boolean') {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'script', field: 'archived' })
  }
  const renaming = input.name !== undefined
  const name = renaming
    ? assertScriptName(input.name ?? '')
    : undefined
  if (!renaming && input.isStarred === undefined && input.archived === undefined) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'script', field: 'body' })
  }

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    if (name !== undefined) {
      script.name = name
      touchScript(script, nowIso())
    }
    if (input.isStarred !== undefined) {
      script.isStarred = input.isStarred
    }
    if (input.archived !== undefined) {
      script.archivedAt = input.archived
        ? nowIso()
        : null
    }
    return toScriptDto(script)
  })
}

export async function deleteScript(store: LocalStore, scriptId: string): Promise<null> {
  return store.update((state) => {
    const index = state.scripts.findIndex(script => script.id === scriptId)
    if (index < 0) {
      throw new DomainError('SCRIPT_NOT_FOUND')
    }
    state.scripts.splice(index, 1)
    state.aiEdits = state.aiEdits.filter(edit => edit.scriptId !== scriptId)
    return null
  })
}
