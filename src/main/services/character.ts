/**
 * Character cards and the script-wide roster.
 *
 * The roster is the sum of per-scene casts (shared counting rule) plus cards whose name has not been
 * written into the body yet, so a freshly created card still shows up with zero dialogue.
 */

import type {
  ScriptCharacterCreateInput,
  ScriptCharacterDto,
  ScriptCharacterRosterEntry,
} from '@shared/types'
import type { LocalStore, ScriptCharacterRecord } from '../data/store'
import {
  SCRIPT_DESCRIPTION_MAX_LENGTH,
  SCRIPT_ENTITY_NAME_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { summarizeScriptSceneCast } from '@shared/utils/script-cast'
import { uuid7 } from '@shared/utils/uuid7'
import { requireScript, sortScenes, touchScript } from './script-access'
import { assertScriptBody, assertScriptLine } from './validation'

function toDto(scriptId: string, character: ScriptCharacterRecord): ScriptCharacterDto {
  return {
    id: character.id,
    scriptId,
    name: character.name,
    description: character.description,
    createdAt: character.createdAt,
    updatedAt: character.updatedAt,
  }
}

export async function listScriptCharacters(
  store: LocalStore,
  scriptId: string,
): Promise<ScriptCharacterDto[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  return [...script.characters]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map(character => toDto(scriptId, character))
}

export async function createScriptCharacter(
  store: LocalStore,
  scriptId: string,
  input: ScriptCharacterCreateInput,
): Promise<ScriptCharacterDto> {
  const name = assertScriptLine(
    input.name,
    { maxLength: SCRIPT_ENTITY_NAME_MAX_LENGTH },
    'character',
    'name',
  )
  const description = input.description === undefined
    ? ''
    : assertScriptBody(
        input.description,
        { maxLength: SCRIPT_DESCRIPTION_MAX_LENGTH },
        'character',
        'description',
      )

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const now = nowIso()
    const character: ScriptCharacterRecord = {
      id: uuid7(),
      name,
      description,
      createdAt: now,
      updatedAt: now,
    }
    script.characters.push(character)
    touchScript(script, now)
    return toDto(scriptId, character)
  })
}

export async function listScriptCharacterRoster(
  store: LocalStore,
  scriptId: string,
): Promise<ScriptCharacterRosterEntry[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)

  const cardNames = new Map<string, string>(script.characters.map(character => [character.id, character.name]))
  const entries: ScriptCharacterRosterEntry[] = []
  const byId = new Map<string, ScriptCharacterRosterEntry>()
  const byName = new Map<string, ScriptCharacterRosterEntry>()

  const ensure = (name: string, characterId: string | null): ScriptCharacterRosterEntry => {
    let existing = characterId
      ? byId.get(characterId)
      : undefined
    if (!existing) {
      const named = byName.get(name)
      if (named && (!characterId || !named.characterId || named.characterId === characterId)) {
        existing = named
      }
    }
    if (existing) {
      if (characterId) {
        existing.characterId = characterId
        byId.set(characterId, existing)
      }
      if (!byName.has(name)) {
        byName.set(name, existing)
      }
      return existing
    }
    const entry: ScriptCharacterRosterEntry = { name, characterId, dialogueCount: 0 }
    if (characterId) {
      byId.set(characterId, entry)
    }
    byName.set(name, entry)
    entries.push(entry)
    return entry
  }

  for (const scene of sortScenes(script.scenes)) {
    for (const cast of summarizeScriptSceneCast(scene.blocks, cardNames)) {
      const entry = ensure(cast.name, cast.characterId)
      entry.dialogueCount += cast.dialogueCount
    }
  }

  for (const character of script.characters) {
    ensure(character.name.trim(), character.id)
  }

  return entries.sort((a, b) =>
    b.dialogueCount - a.dialogueCount || a.name.localeCompare(b.name, 'zh'),
  )
}
