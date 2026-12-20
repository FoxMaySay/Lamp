/**
 * Location cards: derived from scene heading places in the script body, with editable descriptions.
 *
 * Scene heading places (or the scene metadata location when a scene has no heading yet) create
 * cards automatically; cards whose name no longer appears are removed. Counts are computed on read
 * from the script scenes and sorted from most appearances to least.
 */

import type {
  ScriptLocationDto,
  ScriptLocationUpdateInput,
} from '@shared/types'
import type { LocalStore, ScriptLocationRecord, ScriptRecord } from '../data/store'
import {
  SCRIPT_DESCRIPTION_MAX_LENGTH,
  SCRIPT_SCENE_LOCATION_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { parseSceneHeading } from '@shared/utils/script-blocks'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'
import { requireScript, sortScenes, touchScript } from './script-access'
import { assertScriptBody } from './validation'

function sceneLocationNames(scene: ScriptRecord['scenes'][number]): string[] {
  const names = new Set<string>()
  for (const block of scene.blocks) {
    if (block.type !== 'scene') {
      continue
    }
    const place = parseSceneHeading(block.text, block.heading).place.trim()
    if (place) {
      names.add(place.slice(0, SCRIPT_SCENE_LOCATION_MAX_LENGTH))
    }
  }
  if (names.size === 0) {
    const meta = scene.location.trim()
    if (meta) {
      names.add(meta.slice(0, SCRIPT_SCENE_LOCATION_MAX_LENGTH))
    }
  }
  return [...names]
}

function countLocations(script: ScriptRecord): Map<string, number> {
  const counts = new Map<string, number>()
  for (const scene of sortScenes(script.scenes)) {
    for (const name of sceneLocationNames(scene)) {
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return counts
}

/**
 * Reconciles stored location cards with the names referenced by the script body.
 * Descriptions of surviving cards are preserved; new names get an empty description.
 */
export function syncScriptLocations(script: ScriptRecord, now: string): boolean {
  const referenced = new Set(countLocations(script).keys())
  const before = script.locations.length
  const existingNames = new Set(script.locations.map(location => location.name))
  script.locations = script.locations.filter(location => referenced.has(location.name))
  let changed = script.locations.length !== before
  for (const name of referenced) {
    if (existingNames.has(name)) {
      continue
    }
    const location: ScriptLocationRecord = {
      id: uuid7(),
      name,
      description: '',
      createdAt: now,
      updatedAt: now,
    }
    script.locations.push(location)
    changed = true
  }
  return changed
}

function toDto(script: ScriptRecord, location: ScriptLocationRecord, counts: Map<string, number>): ScriptLocationDto {
  return {
    id: location.id,
    scriptId: script.id,
    name: location.name,
    description: location.description,
    sceneCount: counts.get(location.name) ?? 0,
    createdAt: location.createdAt,
    updatedAt: location.updatedAt,
  }
}

export async function listScriptLocations(
  store: LocalStore,
  scriptId: string,
): Promise<ScriptLocationDto[]> {
  let state = await store.read()
  let script = requireScript(state, scriptId)
  const referenced = countLocations(script)
  const synced = script.locations.length === referenced.size
    && script.locations.every(location => referenced.has(location.name))
  if (!synced) {
    await store.update((current) => {
      const target = requireScript(current, scriptId)
      syncScriptLocations(target, nowIso())
      return null
    })
    state = await store.read()
    script = requireScript(state, scriptId)
  }
  const counts = countLocations(script)
  return [...script.locations]
    .sort((a, b) =>
      (counts.get(b.name) ?? 0) - (counts.get(a.name) ?? 0)
      || a.createdAt.localeCompare(b.createdAt)
      || a.id.localeCompare(b.id),
    )
    .map(location => toDto(script, location, counts))
}

export async function updateScriptLocation(
  store: LocalStore,
  scriptId: string,
  locationId: string,
  input: ScriptLocationUpdateInput,
): Promise<ScriptLocationDto> {
  const description = assertScriptBody(
    input.description,
    { maxLength: SCRIPT_DESCRIPTION_MAX_LENGTH },
    'location',
    'description',
  )

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const location = script.locations.find(record => record.id === locationId)
    if (!location) {
      throw new DomainError('SCRIPT_LOCATION_NOT_FOUND')
    }
    const now = nowIso()
    location.description = description
    location.updatedAt = now
    touchScript(script, now)
    return toDto(script, location, countLocations(script))
  })
}
