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
import type { LocalStore, ScriptRecord, StoreFile } from '../data/store'
import { nowIso } from '@shared/utils/date'
import { isTrashExpired } from '@shared/utils/script-trash'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'
import { requireScript, requireScriptRecord, requireTrashedScript, sortScenes, touchScript } from './script-access'
import { assertScriptCover, assertScriptKind, assertScriptName } from './validation'

function toScriptDto(script: ScriptRecord): ScriptDto {
  return {
    id: script.id,
    name: script.name,
    kind: script.kind,
    isStarred: script.isStarred,
    archivedAt: script.archivedAt,
    deletedAt: script.deletedAt,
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
    dialogueCount: script.scenes.reduce(
      (total, scene) => total + scene.blocks.filter(block => block.type === 'dialogue').length,
      0,
    ),
    sceneCount: script.scenes.length,
    sceneBlockCount: script.scenes.reduce(
      (total, scene) => total + scene.blocks.filter(block => block.type === 'scene').length,
      0,
    ),
    locationCount: new Set(
      script.scenes
        .map(scene => scene.location.trim())
        .filter(Boolean),
    ).size,
    storyboardCount: script.storyboards.length,
    scriptChars: script.scenes.reduce((total, scene) => total + scene.contentChars, 0),
  }
}

function removeScripts(state: StoreFile, scriptIds: Set<string>): void {
  state.scripts = state.scripts.filter(script => !scriptIds.has(script.id))
  state.aiEdits = state.aiEdits.filter(edit => !scriptIds.has(edit.scriptId))
}

export async function purgeExpiredTrash(store: LocalStore, now = Date.now()): Promise<void> {
  const state = await store.read()
  const expiredIds = new Set(
    state.scripts
      .filter(script => script.deletedAt !== null && isTrashExpired(script.deletedAt, now))
      .map(script => script.id),
  )
  if (expiredIds.size === 0) {
    return
  }
  await store.update((current) => {
    removeScripts(current, expiredIds)
  })
}

export async function listScripts(store: LocalStore): Promise<ScriptListDto[]> {
  await purgeExpiredTrash(store)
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
    archivedAt: script.archivedAt,
    createdAt: script.createdAt,
    updatedAt: script.updatedAt,
    stats: toStats(script),
    scenes: sortScenes(script.scenes).map(toSceneSummary),
    cover: script.cover,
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
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      cover: null,
      outline: null,
      worldview: null,
      characters: [],
      relations: [],
      locations: [],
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
  const cover = input.cover !== undefined
    ? assertScriptCover(input.cover)
    : undefined
  if (!renaming && cover === undefined && input.isStarred === undefined && input.archived === undefined) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'script', field: 'body' })
  }

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    if (name !== undefined) {
      script.name = name
      touchScript(script, nowIso())
    }
    if (cover !== undefined) {
      script.cover = cover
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

export async function deleteScript(store: LocalStore, scriptId: string): Promise<ScriptDto> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    script.deletedAt = nowIso()
    script.archivedAt = null
    return toScriptDto(script)
  })
}

export async function restoreScript(store: LocalStore, scriptId: string): Promise<ScriptDto> {
  return store.update((state) => {
    const script = requireScriptRecord(state, scriptId)
    script.deletedAt = null
    return toScriptDto(script)
  })
}

export async function purgeScript(store: LocalStore, scriptId: string): Promise<null> {
  return store.update((state) => {
    requireTrashedScript(state, scriptId)
    removeScripts(state, new Set([scriptId]))
    return null
  })
}
