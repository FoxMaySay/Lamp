/**
 * Editing state and autosave for a single scene's body.
 *
 * Saving is silent persistence after changes: a 900ms debounce plus a serial queue, where edits made
 * during a save only set a flag and trigger one more save when the current one returns, so a later
 * request can never land first with stale text. Without a sceneId the first save creates the scene
 * before writing the body, so a writer can start on an empty script without visiting the scenes page.
 */

import type { ScriptBlock, ScriptBlockType, ScriptCharacterDto, ScriptCharacterRosterEntry, ShotType } from '@shared/types'
import type { Ref } from 'vue'
import { call } from '@renderer/lib/api'
import { SCRIPT_SCENE_TITLE_MAX_LENGTH } from '@shared/types'
import {
  countScriptBlockChars,
  createScriptBlock,
  defaultSceneTitle,
  nextScriptBlockType,
  scriptSceneHeadingText,
} from '@shared/utils/script-blocks'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export type ScreenplaySaveStatus = 'ready' | 'dirty' | 'saving' | 'saved' | 'error'

const SAVE_DEBOUNCE_MS = 900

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
      const id = byName.get(block.text.trim())
      if (id && id !== block.characterId) {
        block.characterId = id
      }
    }
  }

  function load(next: ScriptBlock[]): void {
    blocks.value = next
    linkCharacters()
    lastSaved.value = blocksSignature(blocks.value)
    status.value = 'ready'
    error.value = ''
  }

  function adoptPersisted(next: ScriptBlock[]): void {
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

  function setType(index: number, type: ScriptBlockType): void {
    const block = blocks.value[index]
    if (!block || (block.type === type && block.plain !== true)) {
      return
    }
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
    blocks.value[index] = {
      id: block.id,
      type: 'shot',
      text: block.text,
      shot,
    }
    return index
  }

  function insertAfter(index: number, type: ScriptBlockType, text = ''): number {
    const block = blocks.value[index]
    const characterId = type === 'dialogue' && block?.type === 'character'
      ? block.characterId
      : undefined
    blocks.value.splice(index + 1, 0, createScriptBlock(type, text, characterId))
    return index + 1
  }

  function splitBlock(index: number, caret: number): number {
    const block = blocks.value[index]
    if (!block) {
      return index
    }
    const before = block.text.slice(0, caret)
    const after = block.text.slice(caret)
    blocks.value[index] = { ...block, text: before }
    const type = nextScriptBlockType(block.type)
    const created = insertAfter(index, type, after)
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

    const caret = previous.text.length
    blocks.value[index - 1] = { ...previous, text: previous.text + current.text }
    blocks.value.splice(index, 1)
    return { index: index - 1, caret }
  }

  function removeBlock(index: number): number {
    const only = blocks.value[0]
    if (blocks.value.length <= 1) {
      if (only) {
        blocks.value[0] = { ...only, text: '' }
      }
      return 0
    }
    blocks.value.splice(index, 1)
    return Math.max(0, index - 1)
  }

  function removeBlockRange(start: number, end: number): number {
    const from = Math.max(0, Math.min(start, end))
    const to = Math.min(blocks.value.length - 1, Math.max(start, end))
    if (to < from) {
      return Math.max(0, from)
    }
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
    blocks.value[index] = {
      id: block.id,
      type: 'action',
      text: block.text,
      plain: true,
    }
    return index
  }

  function appendBlock(type: ScriptBlockType): number {
    blocks.value.push(createScriptBlock(type))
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
    const text = `${block.text.slice(0, range.start)}${character.name}${block.text.slice(range.caret)}`
    blocks.value[index] = { ...block, text, characterId: character.id }
    return range.start + character.name.length
  }

  function assignCharacter(index: number, character: { name: string, characterId: string | null }): number {
    const block = blocks.value[index]
    if (!block) {
      return 0
    }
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
    load,
    adoptPersisted,
    save,
    flush,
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
