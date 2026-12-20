/**
 * Scene reads and writes: the body container behind the left board, the editor and every statistic.
 *
 * A body write normalizes blocks, drops character links that belong to other scripts, and creates a
 * card for every newly typed speaker name — the name in the body is the source of truth, cards are
 * its record. Validation runs before any mutation so a rejected write leaves memory and disk aligned.
 */

import type {
  ScriptBlock,
  ScriptSceneCreateInput,
  ScriptSceneDto,
  ScriptSceneReorderInput,
  ScriptSceneSummaryDto,
  ScriptSceneUpdateInput,
} from '@shared/types'
import type { LocalStore, ScriptCharacterRecord, ScriptRecord, ScriptSceneRecord } from '../data/store'
import {
  SCRIPT_ENTITY_NAME_MAX_LENGTH,
  SCRIPT_SCENE_CONTENT_MAX_LENGTH,
  SCRIPT_SCENE_LOCATION_MAX_LENGTH,
  SCRIPT_SCENE_TITLE_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import {
  countScriptBlockChars,
  normalizeStoredBlocks,
  parseScriptBlocks,
  scriptCharacterName,
  serializeScriptBlocks,
} from '@shared/utils/script-blocks'
import { summarizeScriptSceneCast } from '@shared/utils/script-cast'
import { countScriptChars } from '@shared/utils/script-text'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'
import { syncScriptLocations } from './location'
import { requireScene, requireScript, sortScenes, touchScript } from './script-access'
import { assertScriptBlocks, assertScriptBody, assertScriptLine } from './validation'

export function toSceneDto(scriptId: string, scene: ScriptSceneRecord): ScriptSceneDto {
  return {
    id: scene.id,
    scriptId,
    title: scene.title,
    location: scene.location,
    content: scene.content,
    blocks: normalizeStoredBlocks(scene.blocks),
    contentChars: scene.contentChars,
    sortOrder: scene.sortOrder,
    createdAt: scene.createdAt,
    updatedAt: scene.updatedAt,
  }
}

function toSummary(scene: ScriptSceneRecord): ScriptSceneSummaryDto {
  return {
    id: scene.id,
    title: scene.title,
    location: scene.location,
    sortOrder: scene.sortOrder,
    contentChars: scene.contentChars,
  }
}

function locationValue(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined
  }
  return assertScriptLine(
    raw,
    { maxLength: SCRIPT_SCENE_LOCATION_MAX_LENGTH, allowEmpty: true },
    'scene',
    'location',
  )
}

function stripCharacterId(block: ScriptBlock): ScriptBlock {
  return {
    id: block.id,
    type: block.type,
    text: block.text,
    ...(block.heading
      ? { heading: block.heading }
      : {}),
  }
}

function keepOwnedCharacters(script: ScriptRecord, blocks: ScriptBlock[]): ScriptBlock[] {
  const owned = new Set(script.characters.map(character => character.id))
  return blocks.map(block =>
    block.characterId && !owned.has(block.characterId)
      ? stripCharacterId(block)
      : block,
  )
}

interface CharacterPlan {
  blocks: ScriptBlock[]
  created: ScriptCharacterRecord[]
}

function planSceneCharacters(script: ScriptRecord, blocks: ScriptBlock[], now: string): CharacterPlan {
  const names = [
    ...new Set(blocks.flatMap((block) => {
      if (block.type !== 'character' || block.characterId) {
        return []
      }
      const name = scriptCharacterName(block.text)
      return name && name.length <= SCRIPT_ENTITY_NAME_MAX_LENGTH
        ? [name]
        : []
    })),
  ]
  if (names.length === 0) {
    return { blocks, created: [] }
  }

  const byName = new Map<string, string>()
  for (const character of script.characters) {
    byName.set(character.name.trim(), character.id)
  }

  const created: ScriptCharacterRecord[] = names
    .filter(name => !byName.has(name))
    .map((name) => {
      const character: ScriptCharacterRecord = {
        id: uuid7(),
        name,
        description: '',
        speechStyle: '',
        image: '',
        createdAt: now,
        updatedAt: now,
      }
      byName.set(name, character.id)
      return character
    })

  const linked = blocks.map((block) => {
    if (block.type !== 'character' || block.characterId) {
      return block
    }
    const id = byName.get(scriptCharacterName(block.text))
    return id
      ? { ...block, characterId: id }
      : block
  })

  return { blocks: linked, created }
}

function referencedCharacterIds(script: ScriptRecord): Set<string> {
  const ids = new Set<string>()
  const cardNames = new Map(script.characters.map(character => [character.id, character.name]))
  const idsByName = new Map<string, string[]>()
  for (const character of script.characters) {
    const name = character.name.trim()
    idsByName.set(name, [
      ...idsByName.get(name) ?? [],
      character.id,
    ])
  }
  for (const scene of script.scenes) {
    for (const entry of summarizeScriptSceneCast(scene.blocks, cardNames)) {
      if (entry.characterId) {
        ids.add(entry.characterId)
      }
      else {
        for (const id of idsByName.get(entry.name.trim()) ?? []) {
          ids.add(id)
        }
      }
    }
  }
  return ids
}

// Cards that vanished from the script body are kept only when the character page holds notes
// (bio, speech style, portrait or relationships); otherwise the auto-created card is removed.
function pruneOrphanCharacters(script: ScriptRecord, before: Set<string>): void {
  if (before.size === 0) {
    return
  }
  const after = referencedCharacterIds(script)
  const candidates = new Set([...before].filter(id => !after.has(id)))
  if (candidates.size === 0) {
    return
  }
  const removed = new Set(
    script.characters
      .filter(character =>
        candidates.has(character.id)
        && !character.description.trim()
        && !character.speechStyle.trim()
        && !character.image
        && !script.relations.some(relation =>
          relation.fromCharacterId === character.id || relation.toCharacterId === character.id,
        ),
      )
      .map(character => character.id),
  )
  if (removed.size === 0) {
    return
  }
  script.characters = script.characters.filter(character => !removed.has(character.id))
  script.relations = script.relations.filter(relation =>
    !removed.has(relation.fromCharacterId) && !removed.has(relation.toCharacterId),
  )
}

export function writeSceneBlocks(
  script: ScriptRecord,
  scene: ScriptSceneRecord,
  incoming: ScriptBlock[],
  now: string,
): ScriptBlock[] {
  const before = referencedCharacterIds(script)
  const owned = keepOwnedCharacters(script, assertScriptBlocks(incoming))
  const plan = planSceneCharacters(script, owned, now)
  const content = assertScriptBody(
    serializeScriptBlocks(plan.blocks),
    { maxLength: SCRIPT_SCENE_CONTENT_MAX_LENGTH },
    'scene',
    'content',
  )
  script.characters.push(...plan.created)
  scene.blocks = plan.blocks
  scene.content = content
  scene.contentChars = countScriptBlockChars(plan.blocks)
  scene.updatedAt = now
  pruneOrphanCharacters(script, before)
  syncScriptLocations(script, now)
  touchScript(script, now)
  return scene.blocks
}

export async function getScriptScene(
  store: LocalStore,
  scriptId: string,
  sceneId: string,
): Promise<ScriptSceneDto> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  return toSceneDto(scriptId, requireScene(script, sceneId))
}

export async function createScriptScene(
  store: LocalStore,
  scriptId: string,
  input: ScriptSceneCreateInput,
): Promise<ScriptSceneDto> {
  const title = assertScriptLine(
    input.title,
    { maxLength: SCRIPT_SCENE_TITLE_MAX_LENGTH },
    'scene',
    'title',
  )
  const location = locationValue(input.location) ?? ''

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const now = nowIso()
    const nextOrder = script.scenes.reduce((max, scene) => Math.max(max, scene.sortOrder), -1) + 1
    const scene: ScriptSceneRecord = {
      id: uuid7(),
      title,
      location,
      sortOrder: nextOrder,
      blocks: [],
      content: '',
      contentChars: 0,
      createdAt: now,
      updatedAt: now,
    }
    touchScript(script, now)
    script.scenes.push(scene)
    syncScriptLocations(script, now)
    return toSceneDto(scriptId, scene)
  })
}

export async function updateScriptScene(
  store: LocalStore,
  scriptId: string,
  sceneId: string,
  input: ScriptSceneUpdateInput,
): Promise<ScriptSceneDto> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const scene = requireScene(script, sceneId)
    const now = nowIso()
    const before = referencedCharacterIds(script)

    const title = input.title === undefined
      ? undefined
      : assertScriptLine(
          input.title,
          { maxLength: SCRIPT_SCENE_TITLE_MAX_LENGTH },
          'scene',
          'title',
        )
    const location = locationValue(input.location)
    const writesBody = input.blocks !== undefined || input.content !== undefined
    if (!writesBody && title === undefined && location === undefined) {
      throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'scene' })
    }

    let plan: CharacterPlan | null = null
    let blocks: ScriptBlock[] | undefined
    let content: string | undefined
    let contentChars: number | undefined

    if (input.blocks !== undefined) {
      const owned = keepOwnedCharacters(script, assertScriptBlocks(input.blocks))
      plan = planSceneCharacters(script, owned, now)
      blocks = plan.blocks
      content = assertScriptBody(
        serializeScriptBlocks(blocks),
        { maxLength: SCRIPT_SCENE_CONTENT_MAX_LENGTH },
        'scene',
        'content',
      )
      contentChars = countScriptBlockChars(blocks)
    }
    else if (input.content !== undefined) {
      content = assertScriptBody(
        input.content,
        { maxLength: SCRIPT_SCENE_CONTENT_MAX_LENGTH },
        'scene',
        'content',
      )
      plan = planSceneCharacters(script, keepOwnedCharacters(script, parseScriptBlocks(content)), now)
      blocks = plan.blocks
      contentChars = countScriptChars(content)
    }

    if (title !== undefined) {
      scene.title = title
    }
    if (location !== undefined) {
      scene.location = location
    }
    if (plan) {
      script.characters.push(...plan.created)
    }
    if (blocks !== undefined) {
      scene.blocks = blocks
    }
    if (content !== undefined) {
      scene.content = content
    }
    if (contentChars !== undefined) {
      scene.contentChars = contentChars
    }

    scene.updatedAt = now
    if (plan) {
      pruneOrphanCharacters(script, before)
    }
    syncScriptLocations(script, now)
    touchScript(script, now)
    return toSceneDto(scriptId, scene)
  })
}

export async function reorderScriptScenes(
  store: LocalStore,
  scriptId: string,
  input: ScriptSceneReorderInput,
): Promise<ScriptSceneSummaryDto[]> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const current = new Set(script.scenes.map(scene => scene.id))
    const incoming = input.sceneIds
    const valid = incoming.length === current.size
      && new Set(incoming).size === incoming.length
      && incoming.every(id => current.has(id))
    if (!valid) {
      throw new DomainError('SCRIPT_SCENE_ORDER_CONFLICT')
    }

    const now = nowIso()
    const byId = new Map(script.scenes.map(scene => [scene.id, scene]))
    incoming.forEach((id, index) => {
      const scene = byId.get(id)
      if (!scene) {
        return
      }
      scene.sortOrder = index
      scene.updatedAt = now
    })
    touchScript(script, now)
    return sortScenes(script.scenes).map(toSummary)
  })
}

export async function deleteScriptScene(
  store: LocalStore,
  scriptId: string,
  sceneId: string,
): Promise<null> {
  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const index = script.scenes.findIndex(scene => scene.id === sceneId)
    if (index < 0) {
      throw new DomainError('SCRIPT_SCENE_NOT_FOUND')
    }
    const before = referencedCharacterIds(script)
    script.scenes.splice(index, 1)
    script.storyboards = script.storyboards.filter(storyboard => storyboard.sceneId !== sceneId)
    state.aiEdits = state.aiEdits.filter(edit => edit.sceneId !== sceneId)
    const now = nowIso()
    pruneOrphanCharacters(script, before)
    syncScriptLocations(script, now)
    touchScript(script, now)
    return null
  })
}
