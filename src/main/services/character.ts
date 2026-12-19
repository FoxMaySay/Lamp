/**
 * Character cards, relations and the script-wide roster.
 *
 * The roster is the sum of per-scene casts (shared counting rule) plus cards whose name has not been
 * written into the body yet, so a freshly created card still shows up with zero dialogue. Appearance
 * counts derive from the script body on read instead of being stored, using the same cast summary
 * as the scenes page, which keeps them aligned with the AI context.
 */

import type {
  ScriptBlock,
  ScriptCharacterAppearanceDto,
  ScriptCharacterCreateInput,
  ScriptCharacterDto,
  ScriptCharacterLinkedSceneDto,
  ScriptCharacterRelationDto,
  ScriptCharacterRelationInput,
  ScriptCharacterRosterEntry,
  ScriptCharacterUpdateInput,
} from '@shared/types'
import type { LocalStore, ScriptCharacterRecord, ScriptCharacterRelationRecord, ScriptRecord } from '../data/store'
import {
  SCRIPT_CHARACTER_IMAGE_MAX_LENGTH,
  SCRIPT_DESCRIPTION_MAX_LENGTH,
  SCRIPT_ENTITY_NAME_MAX_LENGTH,
  SCRIPT_RELATION_LABEL_MAX_LENGTH,
  SCRIPT_RELATION_NOTE_MAX_LENGTH,
  SCRIPT_SCENE_CONTENT_MAX_LENGTH,
  SCRIPT_SPEECH_STYLE_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { countScriptBlockChars, serializeScriptBlocks } from '@shared/utils/script-blocks'
import { summarizeScriptSceneCast } from '@shared/utils/script-cast'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'
import { requireScript, sortScenes, touchScript } from './script-access'
import { assertScriptBody, assertScriptLine } from './validation'

const IMAGE_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/u

function requireCharacter(script: ScriptRecord, characterId: string): ScriptCharacterRecord {
  const character = script.characters.find(record => record.id === characterId)
  if (!character) {
    throw new DomainError('SCRIPT_CHARACTER_NOT_FOUND')
  }
  return character
}

function requireRelation(script: ScriptRecord, relationId: string): ScriptCharacterRelationRecord {
  const relation = script.relations.find(record => record.id === relationId)
  if (!relation) {
    throw new DomainError('SCRIPT_RELATION_NOT_FOUND')
  }
  return relation
}

function assertImage(raw: string): string {
  if (typeof raw !== 'string') {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'character', field: 'image' })
  }
  if (raw === '') {
    return ''
  }
  if (raw.length > SCRIPT_CHARACTER_IMAGE_MAX_LENGTH) {
    throw new DomainError('SCRIPT_TEXT_TOO_LONG', {
      resource: 'character',
      field: 'image',
      max: SCRIPT_CHARACTER_IMAGE_MAX_LENGTH,
    })
  }
  if (!IMAGE_DATA_URL_PATTERN.test(raw)) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'character', field: 'image' })
  }
  return raw
}

interface CharacterStats {
  appearanceCount: number
  dialogueCount: number
}

function toDto(
  script: ScriptRecord,
  character: ScriptCharacterRecord,
  stats?: CharacterStats,
): ScriptCharacterDto {
  const resolved = stats ?? statsForCharacter(script, character)
  return {
    id: character.id,
    scriptId: script.id,
    name: character.name,
    description: character.description,
    speechStyle: character.speechStyle,
    image: character.image,
    appearanceCount: resolved.appearanceCount,
    dialogueCount: resolved.dialogueCount,
    createdAt: character.createdAt,
    updatedAt: character.updatedAt,
  }
}

function statsForCharacter(
  script: ScriptRecord,
  character: Pick<ScriptCharacterRecord, 'id' | 'name'>,
): CharacterStats {
  const appearances = collectCharacterAppearances(script, character)
  return {
    appearanceCount: appearances.length,
    dialogueCount: appearances.reduce((total, appearance) => total + appearance.dialogueCount, 0),
  }
}

interface CharacterLookup {
  cardNames: Map<string, string>
  idsByName: Map<string, string[]>
}

function buildCharacterLookup(script: ScriptRecord): CharacterLookup {
  const cardNames = new Map(script.characters.map(character => [character.id, character.name]))
  const idsByName = new Map<string, string[]>()
  for (const character of script.characters) {
    const name = character.name.trim()
    idsByName.set(name, [
      ...idsByName.get(name) ?? [],
      character.id,
    ])
  }
  return { cardNames, idsByName }
}

function sceneCastHits(
  scene: ScriptRecord['scenes'][number],
  lookup: CharacterLookup,
): Map<string, number> {
  const hits = new Map<string, number>()
  for (const entry of summarizeScriptSceneCast(scene.blocks, lookup.cardNames)) {
    const ids = entry.characterId
      ? [entry.characterId]
      : (lookup.idsByName.get(entry.name.trim()) ?? [])
    for (const id of ids) {
      hits.set(id, Math.max(hits.get(id) ?? 0, entry.dialogueCount))
    }
  }
  return hits
}

function buildCharacterStats(script: ScriptRecord): Map<string, CharacterStats> {
  const stats = new Map<string, CharacterStats>(
    script.characters.map(character => [
      character.id,
      { appearanceCount: 0, dialogueCount: 0 },
    ]),
  )
  const lookup = buildCharacterLookup(script)
  for (const scene of sortScenes(script.scenes)) {
    for (const [id, dialogueCount] of sceneCastHits(scene, lookup)) {
      const current = stats.get(id)
      if (!current) {
        continue
      }
      current.appearanceCount += 1
      current.dialogueCount += dialogueCount
    }
  }
  return stats
}

function toRelationDto(relation: ScriptCharacterRelationRecord): ScriptCharacterRelationDto {
  return {
    id: relation.id,
    scriptId: relation.scriptId,
    fromCharacterId: relation.fromCharacterId,
    toCharacterId: relation.toCharacterId,
    relation: relation.relation,
    note: relation.note,
    createdAt: relation.createdAt,
    updatedAt: relation.updatedAt,
  }
}

export function collectCharacterAppearances(
  script: ScriptRecord,
  character: Pick<ScriptCharacterRecord, 'id' | 'name'>,
): ScriptCharacterAppearanceDto[] {
  const lookup = buildCharacterLookup(script)
  const appearances: ScriptCharacterAppearanceDto[] = []
  sortScenes(script.scenes).forEach((scene, index) => {
    const dialogueCount = sceneCastHits(scene, lookup).get(character.id)
    if (dialogueCount === undefined) {
      return
    }
    appearances.push({
      sceneId: scene.id,
      title: scene.title,
      location: scene.location,
      sceneNumber: index + 1,
      dialogueCount,
    })
  })
  return appearances
}

function rewriteSceneBlocks(
  scene: ScriptRecord['scenes'][number],
  blocks: ScriptBlock[],
  now: string,
): void {
  const content = assertScriptBody(
    serializeScriptBlocks(blocks),
    { maxLength: SCRIPT_SCENE_CONTENT_MAX_LENGTH },
    'scene',
    'content',
  )
  scene.blocks = blocks
  scene.content = content
  scene.contentChars = countScriptBlockChars(blocks)
  scene.updatedAt = now
}

export async function listScriptCharacters(
  store: LocalStore,
  scriptId: string,
): Promise<ScriptCharacterDto[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  const stats = buildCharacterStats(script)
  return [...script.characters]
    .sort((a, b) => {
      const activity = (stats.get(b.id)?.dialogueCount ?? 0) - (stats.get(a.id)?.dialogueCount ?? 0)
      return activity || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
    })
    .map(character => toDto(script, character, stats.get(character.id)))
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
      speechStyle: '',
      image: '',
      createdAt: now,
      updatedAt: now,
    }
    script.characters.push(character)
    touchScript(script, now)
    return toDto(script, character)
  })
}

export async function updateScriptCharacter(
  store: LocalStore,
  scriptId: string,
  characterId: string,
  input: ScriptCharacterUpdateInput,
): Promise<ScriptCharacterDto> {
  if (
    input.name === undefined
    && input.description === undefined
    && input.speechStyle === undefined
    && input.image === undefined
  ) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'character', field: 'body' })
  }
  const name = input.name === undefined
    ? undefined
    : assertScriptLine(
        input.name,
        { maxLength: SCRIPT_ENTITY_NAME_MAX_LENGTH },
        'character',
        'name',
      )
  const description = input.description === undefined
    ? undefined
    : assertScriptBody(
        input.description,
        { maxLength: SCRIPT_DESCRIPTION_MAX_LENGTH },
        'character',
        'description',
      )
  const speechStyle = input.speechStyle === undefined
    ? undefined
    : assertScriptBody(
        input.speechStyle,
        { maxLength: SCRIPT_SPEECH_STYLE_MAX_LENGTH },
        'character',
        'speechStyle',
      )
  const image = input.image === undefined
    ? undefined
    : assertImage(input.image)

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const character = requireCharacter(script, characterId)
    const now = nowIso()
    const renamed = name !== undefined && name !== character.name

    if (name !== undefined) {
      character.name = name
    }
    if (description !== undefined) {
      character.description = description
    }
    if (speechStyle !== undefined) {
      character.speechStyle = speechStyle
    }
    if (image !== undefined) {
      character.image = image
    }
    character.updatedAt = now

    if (renamed) {
      for (const scene of script.scenes) {
        let changed = false
        const blocks = scene.blocks.map((block) => {
          if (block.type !== 'character' || block.characterId !== character.id || block.text === name) {
            return block
          }
          changed = true
          return { ...block, text: name ?? block.text }
        })
        if (changed) {
          rewriteSceneBlocks(scene, blocks, now)
        }
      }
    }

    touchScript(script, now)
    return toDto(script, character)
  })
}

export async function deleteScriptCharacter(
  store: LocalStore,
  scriptId: string,
  characterId: string,
): Promise<null> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const character = requireCharacter(script, characterId)
    if (statsForCharacter(script, character).dialogueCount > 0) {
      throw new DomainError('SCRIPT_CHARACTER_HAS_DIALOGUE')
    }
    const now = nowIso()

    script.characters = script.characters.filter(record => record.id !== character.id)
    script.relations = script.relations.filter(relation =>
      relation.fromCharacterId !== character.id && relation.toCharacterId !== character.id,
    )
    for (const scene of script.scenes) {
      let changed = false
      const blocks = scene.blocks.map((block) => {
        if (block.characterId !== character.id) {
          return block
        }
        changed = true
        const { characterId: _removed, ...rest } = block
        return rest
      })
      if (changed) {
        rewriteSceneBlocks(scene, blocks, now)
      }
    }
    touchScript(script, now)
    return null
  })
}

export async function listScriptCharacterRelations(
  store: LocalStore,
  scriptId: string,
): Promise<ScriptCharacterRelationDto[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  return [...script.relations]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map(toRelationDto)
}

export async function saveScriptCharacterRelation(
  store: LocalStore,
  scriptId: string,
  input: ScriptCharacterRelationInput,
): Promise<ScriptCharacterRelationDto> {
  if (typeof input.fromCharacterId !== 'string' || typeof input.toCharacterId !== 'string') {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'character', field: 'relation' })
  }
  const relation = assertScriptLine(
    input.relation,
    { maxLength: SCRIPT_RELATION_LABEL_MAX_LENGTH },
    'character',
    'relation',
  )
  const note = input.note === undefined
    ? ''
    : assertScriptBody(
        input.note,
        { maxLength: SCRIPT_RELATION_NOTE_MAX_LENGTH },
        'character',
        'relationNote',
      )

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const from = requireCharacter(script, input.fromCharacterId)
    const to = requireCharacter(script, input.toCharacterId)
    if (from.id === to.id) {
      throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'character', field: 'relation' })
    }
    const now = nowIso()
    if (input.id !== undefined) {
      const existing = requireRelation(script, input.id)
      existing.fromCharacterId = from.id
      existing.toCharacterId = to.id
      existing.relation = relation
      existing.note = note
      existing.updatedAt = now
      touchScript(script, now)
      return toRelationDto(existing)
    }
    const created: ScriptCharacterRelationRecord = {
      id: uuid7(),
      scriptId: script.id,
      fromCharacterId: from.id,
      toCharacterId: to.id,
      relation,
      note,
      createdAt: now,
      updatedAt: now,
    }
    script.relations.push(created)
    touchScript(script, now)
    return toRelationDto(created)
  })
}

export async function deleteScriptCharacterRelation(
  store: LocalStore,
  scriptId: string,
  relationId: string,
): Promise<null> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const relation = requireRelation(script, relationId)
    script.relations = script.relations.filter(record => record.id !== relation.id)
    touchScript(script, nowIso())
    return null
  })
}

export async function listScriptCharacterLinkedScenes(
  store: LocalStore,
  scriptId: string,
  characterId: string,
): Promise<ScriptCharacterLinkedSceneDto[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  const character = requireCharacter(script, characterId)
  return sortScenes(script.scenes)
    .filter(scene => scene.blocks.some(block => block.characterId === character.id))
    .map(scene => ({ id: scene.id, title: scene.title }))
}

export async function listScriptCharacterAppearances(
  store: LocalStore,
  scriptId: string,
  characterId: string,
): Promise<ScriptCharacterAppearanceDto[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  const character = requireCharacter(script, characterId)
  return collectCharacterAppearances(script, character)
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
