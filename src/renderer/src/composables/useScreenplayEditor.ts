/**
 * Editing state and autosave for a single scene's body.
 *
 * Saving is silent persistence after changes: a 900ms debounce plus a serial queue, where edits made
 * during a save only set a flag and trigger one more save when the current one returns, so a later
 * request can never land first with stale text. Without a sceneId the first save creates the scene
 * before writing the body, so a writer can start on an empty script without visiting the scenes page.
 *
 * An undo/redo stack snapshots blocks before each mutation, cloning nested heading parts; a typing
 * burst in one block coalesces within a time window into one entry. Loading a scene, switching
 * scenes and adopting an AI replacement clear the history.
 */

import type { ScriptBlock, ScriptBlockType, ScriptCharacterDto, ScriptCharacterRosterEntry, ShotType } from '@shared/types'
import type { SceneHeadingParts } from '@shared/utils/script-blocks'
import type { Ref, ShallowRef } from 'vue'
import { call } from '@renderer/lib/api'
import { SCRIPT_SCENE_TITLE_MAX_LENGTH } from '@shared/types'
import {
  composeSceneHeading,
  countScriptBlockChars,
  createScriptBlock,
  defaultSceneTitle,
  nextScriptBlockType,
  scriptCharacterName,
  scriptSceneHeadingText,
} from '@shared/utils/script-blocks'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export type ScreenplaySaveStatus = 'ready' | 'dirty' | 'saving' | 'saved' | 'error'

const SAVE_DEBOUNCE_MS = 900
const HISTORY_LIMIT = 100
const TEXT_COALESCE_MS = 800

function cloneBlocks(blocks: ScriptBlock[]): ScriptBlock[] {
  return blocks.map(block => ({
    ...block,
    ...(block.heading
      ? {
          heading: { ...block.heading },
        }
      : {}),
  }))
}

function blocksSignature(blocks: ScriptBlock[]): string {
  return blocks
    .map(block => `${block.type}\u0001${block.shot ?? ''}\u0001${block.text}\u0001${block.characterId ?? ''}`)
    .join('\u0002')
}

export interface ScreenplayEditorOptions {
  scriptId: string
  sceneId: Ref<string>
  roster: () => ScriptCharacterRosterEntry[]
  onCreated: (sceneId: string) => void
  onSaved: () => void
}

export function useScreenplayEditor(options: ScreenplayEditorOptions) {
  const { t } = useI18n()

  const blocks = ref<ScriptBlock[]>([])
  const status = ref<ScreenplaySaveStatus>('ready')
  const error = ref('')
  const lastSaved = ref('')

  let timer: ReturnType<typeof setTimeout> | null = null
  let inFlight: Promise<void> | null = null
  let again = false

  const charCount = computed(() => countScriptBlockChars(blocks.value))
  const dirty = computed(() => blocksSignature(blocks.value) !== lastSaved.value)

  const past = shallowRef<ScriptBlock[][]>([])
  const future = shallowRef<ScriptBlock[][]>([])
  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)
  let lastRecordKey: string | null = null
  let lastRecordAt = 0

  function clearHistory(): void {
    past.value = []
    future.value = []
    lastRecordKey = null
    lastRecordAt = 0
  }

  function record(key?: string): void {
    const now = Date.now()
    if (key !== undefined && key === lastRecordKey && now - lastRecordAt < TEXT_COALESCE_MS) {
      lastRecordAt = now
      return
    }
    const next = [
      ...past.value,
      cloneBlocks(blocks.value),
    ]
    past.value = next.length > HISTORY_LIMIT
      ? next.slice(next.length - HISTORY_LIMIT)
      : next
    future.value = []
    lastRecordKey = key ?? null
    lastRecordAt = now
  }

  function restore(snapshot: ScriptBlock[]): void {
    blocks.value = cloneBlocks(snapshot)
    linkCharacters()
    lastRecordKey = null
    lastRecordAt = 0
  }

  function moveHistory(
    from: ShallowRef<ScriptBlock[][]>,
    to: ShallowRef<ScriptBlock[][]>,
  ): boolean {
    const snapshot = from.value[from.value.length - 1]
    if (!snapshot) {
      return false
    }
    to.value = [
      ...to.value,
      cloneBlocks(blocks.value),
    ]
    from.value = from.value.slice(0, -1)
    restore(snapshot)
    return true
  }

  function undo(): boolean {
    return moveHistory(past, future)
  }

  function redo(): boolean {
    return moveHistory(future, past)
  }

  function describeSaveError(cause: unknown): string {
    const name = (cause as { data?: { name?: string } }).data?.name
    switch (name) {
      case 'SCRIPT_TEXT_TOO_LONG':
        return t('script.editor.saveError.textTooLong')
      case 'SCRIPT_TEXT_REQUIRED':
        return t('script.editor.saveError.textRequired')
      case 'SCRIPT_SCENE_NOT_FOUND':
        return t('script.editor.saveError.sceneMissing')
      default:
        return t('script.editor.saveError.generic')
    }
  }

  function linkCharacters(): void {
    const byName = new Map<string, string>()
    for (const entry of options.roster()) {
      if (entry.characterId) {
        byName.set(entry.name, entry.characterId)
      }
    }
    if (byName.size === 0) {
      return
    }
    for (const block of blocks.value) {
      if (block.type !== 'character' || block.plain === true) {
        continue
      }
      const id = byName.get(scriptCharacterName(block.text))
      if (id && id !== block.characterId) {
        block.characterId = id
      }
    }
  }

  function load(next: ScriptBlock[]): void {
    clearHistory()
    blocks.value = next
    linkCharacters()
    lastSaved.value = blocksSignature(blocks.value)
    status.value = 'ready'
    error.value = ''
  }

  function adoptPersisted(next: ScriptBlock[]): void {
    clearHistory()
    blocks.value = next
    linkCharacters()
    lastSaved.value = blocksSignature(blocks.value)
    status.value = 'saved'
    error.value = ''
    options.onSaved()
  }

  function scheduleSave(): void {
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = null
      void save()
    }, SAVE_DEBOUNCE_MS)
  }

  function save(): Promise<void> {
    if (!dirty.value) {
      return Promise.resolve()
    }
    if (inFlight) {
      again = true
      return inFlight
    }

    inFlight = runSave().finally(() => {
      inFlight = null
      if (again) {
        again = false
        void save()
      }
    })
    return inFlight
  }

  async function runSave(): Promise<void> {
    status.value = 'saving'
    error.value = ''

    try {
      let sceneId = options.sceneId.value
      let created = ''
      if (!sceneId) {
        const heading = scriptSceneHeadingText(blocks.value)
        const title = (heading ?? '').slice(0, SCRIPT_SCENE_TITLE_MAX_LENGTH) || defaultSceneTitle(1)
        const scene = await call(window.api.scenes.create(options.scriptId, { title }))
        sceneId = scene.id
        created = sceneId
      }

      // Spreading the reactive heading proxy produces a plain object that IPC can structured-clone.
      const wireBlocks = blocks.value.map(({ plain: _plain, heading, ...block }) => ({
        ...block,
        ...(heading
          ? {
              heading: { ...heading },
            }
          : {}),
      }))
      await call(window.api.scenes.update(options.scriptId, sceneId, { blocks: wireBlocks }))
      lastSaved.value = blocksSignature(blocks.value)
      status.value = 'saved'

      options.onSaved()

      if (created) {
        options.sceneId.value = created
        options.onCreated(created)
      }
    }
    catch (cause) {
      status.value = 'error'
      error.value = describeSaveError(cause)
    }
  }

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    for (let round = 0; round < 2 && dirty.value; round += 1) {
      await save()
    }
  }

  watch(blocks, () => {
    if (!dirty.value) {
      if (status.value === 'saved') {
        status.value = 'ready'
      }
      return
    }
    if (status.value !== 'saving') {
      status.value = 'dirty'
    }
    scheduleSave()
  }, { deep: true })

  function setBlockText(index: number, text: string, heading?: SceneHeadingParts): void {
    const block = blocks.value[index]
    if (!block) {
      return
    }
    record(`text:${block.id}`)
    block.text = text
    if (heading && composeSceneHeading(heading)) {
      block.heading = heading
    }
    else {
      delete block.heading
    }
    if (block.type === 'character') {
      linkCharacters()
    }
  }

  function setType(index: number, type: ScriptBlockType): void {
    const block = blocks.value[index]
    if (!block || (block.type === type && block.plain !== true)) {
      return
    }
    record()
    const { plain: _plain, shot: _shot, ...rest } = block
    blocks.value[index] = type === 'character' || type === 'dialogue'
      ? { ...rest, type }
      : { id: rest.id, type, text: rest.text }
    if (type === 'character') {
      linkCharacters()
    }
  }

  function setShot(index: number, shot: ShotType): number {
    const block = blocks.value[index]
    if (!block) {
      return index
    }
    record()
    blocks.value[index] = {
      id: block.id,
      type: 'shot',
      text: block.text,
      shot,
    }
    return index
  }

  function insertAfterRaw(index: number, type: ScriptBlockType, text = ''): number {
    const block = blocks.value[index]
    const characterId = type === 'dialogue' && block?.type === 'character'
      ? block.characterId
      : undefined
    blocks.value.splice(index + 1, 0, createScriptBlock(type, text, characterId))
    return index + 1
  }

  function insertAfter(index: number, type: ScriptBlockType, text = ''): number {
    record()
    return insertAfterRaw(index, type, text)
  }

  function splitBlock(index: number, caret: number): number {
    const block = blocks.value[index]
    if (!block) {
      return index
    }
    record()
    const before = block.text.slice(0, caret)
    const after = block.text.slice(caret)
    blocks.value[index] = { ...block, text: before }
    const type = nextScriptBlockType(block.type)
    const created = insertAfterRaw(index, type, after)
    const continuesSpeech = block.type === 'character' || block.type === 'dialogue'
    const next = blocks.value[created]
    if (next && next.type !== 'scene' && !(type === 'dialogue' && continuesSpeech)) {
      blocks.value[created] = { ...next, plain: true }
    }
    return created
  }

  function mergeWithPrevious(index: number): { index: number, caret: number } | null {
    if (index <= 0) {
      return null
    }
    const previous = blocks.value[index - 1]
    const current = blocks.value[index]
    if (!previous || !current) {
      return null
    }

    record()
    const caret = previous.text.length
    blocks.value[index - 1] = { ...previous, text: previous.text + current.text }
    blocks.value.splice(index, 1)
    return { index: index - 1, caret }
  }

  function removeBlock(index: number): number {
    const only = blocks.value[0]
    if (blocks.value.length <= 1) {
      if (only && only.text !== '') {
        record()
        blocks.value[0] = { ...only, text: '' }
      }
      return 0
    }
    record()
    blocks.value.splice(index, 1)
    return Math.max(0, index - 1)
  }

  function removeBlockRange(start: number, end: number): number {
    const from = Math.max(0, Math.min(start, end))
    const to = Math.min(blocks.value.length - 1, Math.max(start, end))
    if (to < from) {
      return Math.max(0, from)
    }
    record()
    blocks.value.splice(from, to - from + 1)
    if (blocks.value.length === 0) {
      blocks.value.push({
        ...createScriptBlock('action'),
        plain: true,
      })
      return 0
    }
    return Math.min(from, blocks.value.length - 1)
  }

  function clearBlock(index: number): number {
    const block = blocks.value[index]
    if (!block) {
      return index
    }
    record()
    blocks.value[index] = {
      id: block.id,
      type: 'action',
      text: '',
      plain: true,
    }
    return index
  }

  function convertToPlain(index: number): number | null {
    const block = blocks.value[index]
    if (!block || block.type === 'scene' || block.plain === true) {
      return null
    }
    record()
    blocks.value[index] = {
      id: block.id,
      type: 'action',
      text: block.text,
      plain: true,
    }
    return index
  }

  function appendBlock(type: ScriptBlockType, shot?: ShotType): number {
    record()
    blocks.value.push(shot
      ? {
          ...createScriptBlock(type),
          shot,
        }
      : createScriptBlock(type))
    return blocks.value.length - 1
  }

  function applyMention(
    index: number,
    range: { start: number, caret: number },
    character: { id: string, name: string },
  ): number {
    const block = blocks.value[index]
    if (!block) {
      return 0
    }
    record()
    const text = `${block.text.slice(0, range.start)}${character.name}${block.text.slice(range.caret)}`
    blocks.value[index] = { ...block, text, characterId: character.id }
    return range.start + character.name.length
  }

  function assignCharacter(index: number, character: { name: string, characterId: string | null }): number {
    const block = blocks.value[index]
    if (!block) {
      return 0
    }
    record()
    const { characterId: _previous, plain: _plain, ...rest } = block
    blocks.value[index] = character.characterId
      ? {
          ...rest,
          type: 'character',
          text: character.name,
          characterId: character.characterId,
        }
      : { ...rest, type: 'character', text: character.name }
    return character.name.length
  }

  async function createCharacter(name: string): Promise<ScriptCharacterDto> {
    return call(window.api.characters.create(options.scriptId, { name }))
  }

  onBeforeUnmount(() => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    void save().catch(() => {})
  })

  return {
    blocks,
    status,
    error,
    charCount,
    dirty,
    canUndo,
    canRedo,
    load,
    adoptPersisted,
    save,
    flush,
    undo,
    redo,
    setBlockText,
    setType,
    setShot,
    insertAfter,
    splitBlock,
    mergeWithPrevious,
    removeBlock,
    removeBlockRange,
    clearBlock,
    convertToPlain,
    appendBlock,
    applyMention,
    assignCharacter,
    linkCharacters,
    createCharacter,
  }
}
