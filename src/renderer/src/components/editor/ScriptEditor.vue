<script setup lang="ts">
/**
 * Script body editor: block state, keyboard popovers and block-structure operations for one scene.
 *
 * Popover keys are captured on the window so the same Enter does not both pick an item and split the
 * block; scene blocks use a four-cell heading where Tab walks cells; speaker runs are linked by an
 * accent rail whose break points come from the shared cue helper. Multi-block selection paints by
 * dragging across `data-block-index` rows and deletes the selected range on Delete or Backspace.
 *
 * Undo/redo buttons sit beside the format toolbar and the editor intercepts native history keys
 * while focus is inside it or on the page body, keeping textarea undo from bypassing block history.
 */

import type { ScriptAiScope } from '@renderer/types/script-ai'
import type { ScriptBlock, ScriptBlockType, ScriptCharacterDto, ScriptCharacterRosterEntry, ScriptLocationDto, ScriptSceneDto, ShotType } from '@shared/types'
import type { SceneHeadingSlot } from '@shared/utils/script-blocks'
import CharacterHoverPreview from '@renderer/components/characters/CharacterHoverPreview.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import SceneDurationEstimate from '@renderer/components/workbench/SceneDurationEstimate.vue'
import { useCharacterHover } from '@renderer/composables/useCharacterHover'
import { useScreenplayEditor } from '@renderer/composables/useScreenplayEditor'
import { injectScriptAiBridge } from '@renderer/composables/useScriptAiBridge'
import { useScriptFormat } from '@renderer/composables/useScriptFormat'
import { useScriptLiveScene } from '@renderer/composables/useScriptLiveScene'
import { useToast } from '@renderer/composables/useToast'
import { scriptCueSpans, scriptSpeakerKey } from '@renderer/utils/script-cue'
import { SCRIPT_BLOCK_TYPES } from '@shared/types'
import {
  countScriptBlockChars,
  isDefaultSceneTitle,
  nextSceneNumber,
  parseScriptBlocks,
  scriptCharacterName,
  serializeScriptBlocks,
} from '@shared/utils/script-blocks'
import { estimateScriptDuration } from '@shared/utils/script-duration'
import { useEventListener } from '@vueuse/core'
import { Clock, Redo2, Undo2 } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ScriptCharacterMenu from './ScriptCharacterMenu.vue'
import ScriptEditorBlock from './ScriptEditorBlock.vue'
import ScriptEditorToolbar from './ScriptEditorToolbar.vue'
import ScriptMentionMenu from './ScriptMentionMenu.vue'
import ScriptTypeMenu from './ScriptTypeMenu.vue'
import ShotPickerDialog from './ShotPickerDialog.vue'

const props = defineProps<{
  scriptId: string
  scene: { id: string, title: string } | null
  sceneNumber: number
  previousSceneHeading?: string | null
  body: ScriptSceneDto | null
  roster: ScriptCharacterRosterEntry[]
  characters: ScriptCharacterDto[]
  locations: ScriptLocationDto[]
}>()

const emit = defineEmits<{
  saved: []
  created: [sceneId: string]
  charactersChanged: []
}>()

const sceneId = ref(props.scene?.id ?? '')
const activeIndex = ref(-1)
const focusTarget = ref<{ index: number, caret: number | 'start' | 'end', slot?: SceneHeadingSlot, autofill?: boolean } | null>(null)
const blockRange = ref<{ anchor: number, focus: number } | null>(null)

interface PopoverAnchor {
  index: number
  x: number
  y: number
  highlighted: number
}

interface SwitcherState extends PopoverAnchor {
  placement: 'above' | 'below'
}

interface MentionState extends PopoverAnchor {
  start: number
  caret: number
  query: string
}

interface CharacterPickerState extends PopoverAnchor {
  placement: 'above' | 'below'
  query: string
}

const switcher = ref<SwitcherState | null>(null)
const mention = ref<MentionState | null>(null)
const characterPicker = ref<CharacterPickerState | null>(null)
const shotPicker = ref<{ index: number | null, selected: ShotType | null } | null>(null)

const {
  blocks,
  status,
  error,
  charCount,
  dirty,
  canUndo,
  canRedo,
  load,
  adoptPersisted,
  flush,
  undo,
  redo,
  setBlockText,
  setType,
  setShot,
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
} = useScreenplayEditor({
  scriptId: props.scriptId,
  sceneId,
  roster: () => props.roster,
  onCreated: id => emit('created', id),
  onSaved: () => emit('saved'),
})

const liveScene = useScriptLiveScene(props.scriptId)
const { format: scriptFormat } = useScriptFormat(toRef(props, 'scriptId'))

watch([sceneId, charCount], () => {
  liveScene.value = { sceneId: sceneId.value || null, chars: charCount.value }
}, { immediate: true })

onBeforeUnmount(() => {
  liveScene.value = null
})

const toast = useToast()
const { t, locale } = useI18n()
const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

const editorRoot = ref<HTMLElement | null>(null)
const {
  hovered: hoveredCharacter,
  onPointerOver,
  hide: hideCharacterHover,
} = useCharacterHover(() => props.characters)
watch(sceneId, hideCharacterHover)

const SWITCHER_WIDTH = SCRIPT_BLOCK_TYPES.length * 84 + (SCRIPT_BLOCK_TYPES.length - 1) * 2 + 10
const CHARACTER_MENU_WIDTH = 288
const CHARACTER_MENU_HEIGHT = 320

const autoNumbers = computed<string[]>(() => {
  let previous = props.previousSceneHeading ?? null
  return blocks.value.map((block) => {
    const auto = nextSceneNumber(previous, props.sceneNumber)
    if (block.type === 'scene' && block.text.trim()) {
      previous = block.text.trim()
    }
    return auto
  })
})

function americanSpacing(block: ScriptBlock, previous: ScriptBlock | undefined, position: number): string {
  if (scriptFormat.value !== 'american' || position === 0) {
    return ''
  }
  if (block.type === 'dialogue' && (previous?.type === 'character' || previous?.type === 'dialogue')) {
    return ''
  }
  return 'mt-[1em]'
}

function focusBlock(index: number, caret: number | 'start' | 'end', slot?: SceneHeadingSlot, autofill = true): void {
  focusTarget.value = {
    index,
    caret,
    ...(slot
      ? { slot }
      : {}),
    ...(autofill
      ? {}
      : { autofill: false }),
  }
}

function closeMenus(): void {
  switcher.value = null
  mention.value = null
  characterPicker.value = null
}

function seedBlocks(body: ScriptSceneDto | null): ScriptBlock[] {
  if (!body) {
    return [
      { id: 'draft-heading', type: 'scene', text: '' },
    ]
  }
  if (body.blocks.length > 0) {
    return body.blocks
  }
  if (body.content.trim()) {
    return parseScriptBlocks(body.content)
  }
  return [
    {
      id: `${body.id}-heading`,
      type: 'scene',
      text: isDefaultSceneTitle(body.title)
        ? ''
        : body.title,
    },
  ]
}

watch(() => props.body, (body) => {
  if (!body) {
    if (!props.scene) {
      load(seedBlocks(null))
    }
    return
  }
  if (dirty.value) {
    return
  }
  const next = seedBlocks(body)
  if (blocks.value.length > 0 && serializeScriptBlocks(next) === serializeScriptBlocks(blocks.value)) {
    return
  }
  load(next)
}, { immediate: true })

watch(() => props.scene?.id, async (id) => {
  if (id === sceneId.value) {
    return
  }
  await flush()
  closeMenus()
  activeIndex.value = -1
  blockRange.value = null
  focusTarget.value = null
  sceneId.value = id ?? ''
  const incoming = props.body
  load(incoming && incoming.id === (id ?? '')
    ? seedBlocks(incoming)
    : (id
        ? []
        : seedBlocks(null)))
})

function runHistory(direction: 'undo' | 'redo'): void {
  closeMenus()
  blockRange.value = null
  hideCharacterHover()
  const changed = direction === 'undo'
    ? undo()
    : redo()
  if (!changed) {
    return
  }
  const target = activeIndex.value < 0
    ? blocks.value.length - 1
    : Math.min(activeIndex.value, blocks.value.length - 1)
  focusBlock(target, 'end', undefined, false)
}

function onHistoryKey(event: KeyboardEvent): void {
  if (event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) {
    return
  }
  const key = event.key.toLowerCase()
  const isUndo = key === 'z' && !event.shiftKey
  const isRedo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.metaKey)
  if (!isUndo && !isRedo) {
    return
  }
  const active = document.activeElement
  const root = editorRoot.value
  if (active && active !== document.body && (!root || !root.contains(active))) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  runHistory(isUndo ? 'undo' : 'redo')
}

useEventListener(window, 'keydown', onHistoryKey)

watch(() => props.roster, () => linkCharacters())

const cueSpans = computed(() => scriptCueSpans(blocks.value))
const speakerRefs = computed(() => blocks.value.map((_, index) => {
  const key = scriptSpeakerKey(blocks.value, index)
  if (!key) {
    return { characterId: null as string | null, name: '' }
  }
  if (key.startsWith('id:')) {
    return {
      characterId: key.slice(3) as string | null,
      name: '',
    }
  }
  return {
    characterId: null as string | null,
    name: key.slice('name:'.length),
  }
}))

interface EditorGroup {
  key: string
  items: Array<{ block: ScriptBlock, index: number }>
  readingSeconds: number
  videoSeconds: number
  chars: number
}

const blockGroups = computed(() => {
  const groups: EditorGroup[] = []
  blocks.value.forEach((block, index) => {
    const last = groups[groups.length - 1]
    if (last && block.type !== 'scene') {
      last.items.push({ block, index })
    }
    else {
      groups.push({
        key: block.id,
        items: [
          { block, index },
        ],
        readingSeconds: 0,
        videoSeconds: 0,
        chars: 0,
      })
    }
  })
  return groups.map((group) => {
    const groupBlocks = group.items.map(item => item.block)
    const duration = estimateScriptDuration(groupBlocks)
    return {
      ...group,
      readingSeconds: duration.readingSeconds,
      videoSeconds: duration.videoSeconds,
      chars: countScriptBlockChars(groupBlocks),
    }
  })
})

function handleEnter(payload: { index: number, caret: number }): void {
  closeMenus()
  const created = splitBlock(payload.index, payload.caret)
  if (blocks.value[created]?.type === 'scene') {
    focusBlock(created, 'end', 'shot')
  }
  else {
    focusBlock(created, 'start')
  }
}

function handleBackspace(payload: { index: number }): void {
  const block = blocks.value[payload.index]
  if (!block) {
    return
  }
  const converted = convertToPlain(payload.index)
  if (converted !== null) {
    focusBlock(converted, 'start')
    return
  }
  if (block.text.length === 0) {
    focusBlock(removeBlock(payload.index), 'end')
    return
  }
  const merged = mergeWithPrevious(payload.index)
  if (merged) {
    focusBlock(merged.index, merged.caret)
  }
}

function handleDelete(payload: { index: number, caret: number }): void {
  const converted = convertToPlain(payload.index)
  if (converted !== null) {
    focusBlock(converted, payload.caret)
  }
}

function handleArrow(payload: { index: number, direction: -1 | 1 }): void {
  const target = payload.index + payload.direction
  if (target < 0 || target >= blocks.value.length) {
    return
  }
  focusBlock(target, payload.direction < 0
    ? 'end'
    : 'start')
}

function handleClose(index: number): void {
  if (blocks.value[index]?.type !== 'scene') {
    return
  }
  closeMenus()
  focusBlock(clearBlock(index), 'start')
}

const selectedRange = computed(() => {
  const state = blockRange.value
  if (!state) {
    return null
  }
  return {
    from: Math.min(state.anchor, state.focus),
    to: Math.max(state.anchor, state.focus),
  }
})

function isBlockSelected(index: number): boolean {
  const range = selectedRange.value
  return Boolean(range && index >= range.from && index <= range.to)
}

const aiBridge = injectScriptAiBridge()

const aiScope = computed<ScriptAiScope>(() => ({
  sceneId: sceneId.value || null,
  sceneTitle: props.scene?.title ?? '',
  hasSelection: Boolean(selectedRange.value),
}))

function selectedBlockIds(): string[] {
  const range = selectedRange.value
  if (!range)
    return []
  return blocks.value
    .slice(range.from, range.to + 1)
    .map(block => block.id)
}

watch(aiScope, (scope) => {
  aiBridge?.syncScope(scope)
}, { immediate: true })

onMounted(() => {
  if (!aiBridge)
    return
  aiBridge.register({
    flush: async () => {
      await flush()
      if (status.value === 'error' || dirty.value)
        throw new Error('scene save failed')
    },
    readAiContext: () => ({
      sceneId: sceneId.value || null,
      selectionBlockIds: selectedBlockIds(),
    }),
    replaceSceneBlocks: (next) => {
      blockRange.value = null
      activeIndex.value = -1
      adoptPersisted(next)
    },
  })
  aiBridge.syncScope(aiScope.value)
})

onBeforeUnmount(() => {
  aiBridge?.unregister()
})

function blockIndexAt(x: number, y: number): number | null {
  const host = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-block-index]')
  const index = Number(host?.dataset.blockIndex)
  return Number.isInteger(index)
    ? index
    : null
}

let dragAnchor: number | null = null

function startBlockRange(event: PointerEvent): void {
  if (event.pointerType === 'touch' || event.button !== 0) {
    return
  }
  if ((event.target as Element | null)?.closest('button')) {
    return
  }
  blockRange.value = null
  activeIndex.value = -1
  const index = blockIndexAt(event.clientX, event.clientY)
  if (index === null) {
    return
  }
  closeMenus()
  dragAnchor = index
}

function extendBlockRange(event: PointerEvent): void {
  const anchor = dragAnchor
  if (anchor === null) {
    return
  }
  const index = blockIndexAt(event.clientX, event.clientY)
  if (index === null) {
    return
  }
  if (!blockRange.value) {
    if (index === anchor) {
      return
    }
    ;(document.activeElement as HTMLElement | null)?.blur()
    activeIndex.value = -1
  }
  blockRange.value = { anchor, focus: index }
  window.getSelection()?.removeAllRanges()
  event.preventDefault()
}

function finishBlockRange(): void {
  dragAnchor = null
}

function deleteSelectedBlocks(): void {
  const range = selectedRange.value
  if (!range) {
    return
  }
  blockRange.value = null
  focusBlock(removeBlockRange(range.from, range.to), 'start')
}

useEventListener(window, 'pointermove', extendBlockRange)
useEventListener(window, 'pointerup', finishBlockRange)
useEventListener(window, 'pointercancel', finishBlockRange)

useEventListener(window, 'pointerdown', (event: PointerEvent) => {
  if (!blockRange.value) {
    return
  }
  if ((event.target as Element | null)?.closest('[data-script-body]')) {
    return
  }
  blockRange.value = null
})

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (!blockRange.value || event.isComposing) {
    return
  }
  const range = selectedRange.value
  if (!range) {
    return
  }

  if (event.key === 'Escape') {
    blockRange.value = null
    focusBlock(range.from, 'start')
    event.preventDefault()
    return
  }

  if (!event.metaKey && !event.ctrlKey && (event.key === 'Backspace' || event.key === 'Delete')) {
    event.preventDefault()
    event.stopPropagation()
    deleteSelectedBlocks()
    return
  }

  blockRange.value = null
}, { capture: true })

function openSwitcher(payload: { index: number, rect: DOMRect }): void {
  openSwitcherAt(payload.index, payload.rect)
}

function openMoreSwitcher(rect: DOMRect): void {
  const index = activeIndex.value >= 0
    ? activeIndex.value
    : Math.max(0, blocks.value.length - 1)
  openSwitcherAt(index, rect)
}

function clampPopoverX(left: number, width: number): number {
  return Math.max(12, Math.min(left, window.innerWidth - width - 12))
}

function openSwitcherAt(index: number, rect: DOMRect): void {
  closeMenus()
  const block = blocks.value[index]
  const placement: 'above' | 'below' = rect.top < 320
    ? 'below'
    : 'above'
  switcher.value = {
    index,
    x: clampPopoverX(rect.left, SWITCHER_WIDTH),
    y: placement === 'above'
      ? rect.top
      : rect.bottom,
    placement,
    highlighted: Math.max(0, SCRIPT_BLOCK_TYPES.indexOf(block?.type ?? 'action')),
  }
}

function applySwitcher(index: number): void {
  const state = switcher.value
  const type = SCRIPT_BLOCK_TYPES[index]
  if (!state || !type) {
    return
  }
  if (type === 'shot') {
    openShotPicker(blocks.value[state.index] ? state.index : null)
    return
  }
  switcher.value = null
  if (!blocks.value[state.index]) {
    focusAfterType(appendBlock(type))
    return
  }
  setType(state.index, type)
  focusAfterType(state.index)
}

function openShotPicker(index: number | null): void {
  closeMenus()
  const block = index === null
    ? null
    : blocks.value[index]
  const selected = block && block.type === 'shot' && block.shot
    ? block.shot
    : null
  shotPicker.value = {
    index: index !== null && block
      ? index
      : null,
    selected,
  }
}

function chooseShot(shot: ShotType): void {
  const state = shotPicker.value
  if (!state) {
    return
  }
  shotPicker.value = null
  const existing = state.index !== null
    ? blocks.value[state.index]
    : undefined
  let index: number
  if (existing) {
    index = state.index as number
    setShot(index, shot)
  }
  else {
    index = appendBlock('shot', shot)
  }
  focusBlock(index, 'end')
}

function focusAfterType(index: number): void {
  focusBlock(index, 'end', blocks.value[index]?.type === 'scene'
    ? 'shot'
    : undefined)
}

function highlightSwitcher(index: number): void {
  if (switcher.value) {
    switcher.value.highlighted = index
  }
}

function moveSwitcher(delta: number): void {
  const state = switcher.value
  if (!state) {
    return
  }
  const total = SCRIPT_BLOCK_TYPES.length
  state.highlighted = (state.highlighted + delta + total) % total
}

function onSwitcherKey(event: KeyboardEvent): void {
  const state = switcher.value
  if (!state) {
    return
  }

  if (event.key === 'Tab' || event.key === 'ArrowRight') {
    moveSwitcher(1)
  }
  else if (event.key === 'ArrowLeft') {
    moveSwitcher(-1)
  }
  else if (/^[1-9]$/u.test(event.key)) {
    applySwitcher(Number(event.key) - 1)
  }
  else if (event.key === 'Enter') {
    applySwitcher(state.highlighted)
  }
  else if (event.key === 'Escape') {
    switcher.value = null
    focusBlock(state.index, 'end')
  }
  else if (event.key.length === 1 || event.key === 'Backspace') {
    switcher.value = null
    return
  }
  else {
    return
  }

  event.preventDefault()
  event.stopPropagation()
}

const mentionRoster = computed(() => {
  const names = new Set(props.roster.map(entry => entry.name))
  const pending: ScriptCharacterRosterEntry[] = []
  for (const block of blocks.value) {
    if (block.type !== 'character') {
      continue
    }
    const name = scriptCharacterName(block.text)
    if (!name || names.has(name)) {
      continue
    }
    names.add(name)
    pending.push({ name, characterId: block.characterId ?? null, dialogueCount: 0 })
  }
  return pending.length > 0
    ? [
        ...props.roster,
        ...pending,
      ]
    : props.roster
})

const mentionCharacters = computed(() => {
  const query = mention.value?.query.trim() ?? ''
  if (!query) {
    return mentionRoster.value.slice(0, 8)
  }
  return mentionRoster.value.filter(entry => entry.name.includes(query)).slice(0, 8)
})

const mentionCreateName = computed(() => {
  const query = mention.value?.query.trim() ?? ''
  if (!query) {
    return ''
  }
  return mentionRoster.value.some(entry => entry.name === query)
    ? ''
    : query
})

const mentionTotal = computed(() => mentionCharacters.value.length + (mentionCreateName.value ? 1 : 0))

function openMention(payload: { index: number, query: string, start: number, caret: number, rect: DOMRect }): void {
  closeMenus()
  mention.value = {
    index: payload.index,
    x: clampPopoverX(payload.rect.left, 280),
    y: payload.rect.bottom,
    start: payload.start,
    caret: payload.caret,
    query: payload.query,
    highlighted: 0,
  }
}

function highlightMention(index: number): void {
  if (mention.value) {
    mention.value.highlighted = index
  }
}

async function linkNewCharacter(state: MentionState, name: string): Promise<void> {
  try {
    const created = await createCharacter(name)
    const caret = applyMention(state.index, { start: state.start, caret: state.caret }, {
      id: created.id,
      name: created.name,
    })
    mention.value = null
    focusBlock(state.index, caret)
    emit('charactersChanged')
    toast.show({
      tone: 'success',
      title: t('script.editor.characterCreated', { name: created.name }),
    })
  }
  catch {
    mention.value = null
    toast.show({
      tone: 'error',
      title: t('script.editor.characterCreateFailed'),
    })
  }
}

async function chooseMention(index: number): Promise<void> {
  const state = mention.value
  if (!state) {
    return
  }

  const entry = mentionCharacters.value[index]
  if (entry) {
    if (!entry.characterId) {
      await linkNewCharacter(state, entry.name)
      return
    }
    const caret = applyMention(state.index, { start: state.start, caret: state.caret }, { id: entry.characterId, name: entry.name })
    mention.value = null
    focusBlock(state.index, caret)
    return
  }

  const name = mentionCreateName.value
  if (!name) {
    mention.value = null
    return
  }

  await linkNewCharacter(state, name)
}

function onMentionKey(event: KeyboardEvent): void {
  const state = mention.value
  if (!state) {
    return
  }

  if (event.key === 'ArrowDown') {
    if (mentionTotal.value > 0) {
      state.highlighted = (state.highlighted + 1) % mentionTotal.value
    }
  }
  else if (event.key === 'ArrowUp') {
    if (mentionTotal.value > 0) {
      state.highlighted = (state.highlighted - 1 + mentionTotal.value) % mentionTotal.value
    }
  }
  else if (event.key === 'Enter' || event.key === 'Tab') {
    void chooseMention(state.highlighted)
  }
  else if (event.key === 'Escape') {
    mention.value = null
    focusBlock(state.index, state.caret)
  }
  else {
    return
  }

  event.preventDefault()
  event.stopPropagation()
}

const pickerRoster = ref<ScriptCharacterRosterEntry[]>([])

watch(() => props.roster, (next) => {
  if (!characterPicker.value) {
    pickerRoster.value = next
  }
}, { immediate: true })

const pickerQuery = computed(() => characterPicker.value?.query.trim() ?? '')

const pickerEntries = computed(() => {
  const query = pickerQuery.value
  if (!query) {
    return pickerRoster.value
  }
  return pickerRoster.value.filter(entry => entry.name.includes(query))
})

const pickerFreeform = computed(() =>
  Boolean(pickerQuery.value) && !pickerEntries.value.some(entry => entry.name === pickerQuery.value),
)

const pickerTotal = computed(() => pickerEntries.value.length + (pickerFreeform.value ? 1 : 0))

function openCharacterPicker(payload: { index: number, query: string, rect: DOMRect }): void {
  const block = blocks.value[payload.index]
  if (!block || block.type !== 'character' || block.plain === true) {
    return
  }

  closeMenus()
  pickerRoster.value = props.roster

  const above = payload.rect.bottom + CHARACTER_MENU_HEIGHT > window.innerHeight
    && payload.rect.top > CHARACTER_MENU_HEIGHT
  const name = block.text.trim()
  const query = payload.query.trim()
  const candidates = query
    ? pickerRoster.value.filter(entry => entry.name.includes(query))
    : pickerRoster.value
  const matched = candidates.findIndex(entry => entry.name === name)

  characterPicker.value = {
    index: payload.index,
    x: clampPopoverX(payload.rect.left, CHARACTER_MENU_WIDTH),
    y: above ? payload.rect.top : payload.rect.bottom,
    placement: above ? 'above' : 'below',
    query: payload.query,
    highlighted: Math.max(0, matched),
  }
}

function highlightCharacter(index: number): void {
  if (characterPicker.value) {
    characterPicker.value.highlighted = index
  }
}

function chooseCharacter(index: number): void {
  const state = characterPicker.value
  if (!state) {
    return
  }
  const entry = pickerEntries.value[index]
  characterPicker.value = null
  if (!entry) {
    focusBlock(state.index, 'end')
    return
  }
  focusBlock(state.index, assignCharacter(state.index, entry))
}

function onCharacterKey(event: KeyboardEvent): void {
  const state = characterPicker.value
  if (!state) {
    return
  }

  if (event.key === 'ArrowDown') {
    if (pickerTotal.value > 0) {
      state.highlighted = (state.highlighted + 1) % pickerTotal.value
    }
  }
  else if (event.key === 'ArrowUp') {
    if (pickerTotal.value > 0) {
      state.highlighted = (state.highlighted - 1 + pickerTotal.value) % pickerTotal.value
    }
  }
  else if (event.key === 'Enter') {
    const entry = pickerEntries.value[state.highlighted]
    const current = blocks.value[state.index]?.text.trim() ?? ''
    if (!entry || entry.name === current) {
      characterPicker.value = null
      return
    }
    event.preventDefault()
    event.stopPropagation()
    chooseCharacter(state.highlighted)
    return
  }
  else if (event.key === 'Escape') {
    characterPicker.value = null
    event.preventDefault()
    event.stopPropagation()
    return
  }
  else if (event.key === 'Tab') {
    characterPicker.value = null
    return
  }
  else {
    return
  }

  event.preventDefault()
  event.stopPropagation()
}

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.isComposing) {
    return
  }
  if (switcher.value) {
    onSwitcherKey(event)
  }
  else if (characterPicker.value) {
    onCharacterKey(event)
  }
  else if (mention.value) {
    onMentionKey(event)
  }
}, { capture: true })

useEventListener(window, 'mousedown', () => closeMenus())

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void flush()
  }
})

const activeType = computed<ScriptBlockType | null>(() => {
  const block = blocks.value[activeIndex.value]
  return block && block.plain !== true
    ? block.type
    : null
})

const switcherType = computed<ScriptBlockType | null>(() => {
  const block = blocks.value[switcher.value?.index ?? -1]
  return block && block.plain !== true
    ? block.type
    : null
})

function applyToolbarType(type: ScriptBlockType): void {
  if (type === 'shot') {
    const active = blocks.value[activeIndex.value]
    openShotPicker(active ? activeIndex.value : null)
    return
  }
  closeMenus()
  if (blocks.value[activeIndex.value]) {
    setType(activeIndex.value, type)
    focusAfterType(activeIndex.value)
    return
  }
  focusAfterType(appendBlock(type))
}

function handleNext(index: number): void {
  closeMenus()
  if (blocks.value[index + 1]) {
    focusBlock(index + 1, 'start')
    return
  }
  focusBlock(appendBlock('action'), 'start')
}

defineExpose({ flush })
</script>

<template>
  <div
    ref="editorRoot"
    class="relative flex min-h-full flex-col"
    data-script-editor
    @mouseover="onPointerOver($event, editorRoot)"
    @mouseleave="hideCharacterHover"
    @pointerdown.capture="hideCharacterHover"
    @input.capture="hideCharacterHover"
  >
    <div class="pointer-events-none sticky top-3 z-20 h-0" role="presentation">
      <CharacterHoverPreview :character="hoveredCharacter" />
    </div>

    <div class="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-canvas/85 px-4 py-2.5 backdrop-blur lg:px-8">
      <div class="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-clip">
        <ScriptEditorToolbar class="min-w-0 flex-1" :active-type="activeType" @select="applyToolbarType" @more="openMoreSwitcher" />
      </div>
      <div class="flex shrink-0 items-center gap-0.5">
        <Button
          variant="ghost"
          size="sm"
          class="w-8 px-0"
          :disabled="!canUndo"
          :aria-label="t('script.editor.history.undo')"
          :title="t('script.editor.history.undoTitle')"
          @click="runHistory('undo')"
        >
          <Undo2 class="size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="w-8 px-0"
          :disabled="!canRedo"
          :aria-label="t('script.editor.history.redo')"
          :title="t('script.editor.history.redoTitle')"
          @click="runHistory('redo')"
        >
          <Redo2 class="size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        </Button>
      </div>
      <slot name="toolbar-actions" />
    </div>

    <div class="mx-auto w-full max-w-3xl flex-1 px-8 py-6">
      <p v-if="!props.scene" class="mb-3 px-1 text-[13px] text-muted">
        {{ t('script.editor.noSceneHint') }}
      </p>

      <p v-if="blocks.length === 0" class="py-6 text-center text-[14px] text-muted">
        {{ t('script.editor.loading') }}
      </p>

      <div v-else class="space-y-4" data-script-body @pointerdown="startBlockRange">
        <div v-for="group in blockGroups" :key="group.key" class="space-y-1.5">
          <Card :padded="false" class="px-4 py-4 sm:px-6 sm:py-5">
            <div :class="scriptFormat === 'american' ? 'space-y-0' : 'space-y-1'">
              <ScriptEditorBlock
                v-for="({ block, index }, position) in group.items"
                :key="block.id"
                :block="block"
                :index="index"
                :format="scriptFormat"
                :class="americanSpacing(block, group.items[position - 1]?.block, position)"
                :scene-number="props.sceneNumber"
                :auto-scene-number="autoNumbers[index] ?? ''"
                :focused="activeIndex === index"
                :selected="isBlockSelected(index)"
                :focus-request="focusTarget"
                :cue="cueSpans[index] ?? null"
                :hover-character-id="speakerRefs[index]?.characterId ?? null"
                :hover-character-name="speakerRefs[index]?.name ?? ''"
                :locations="props.locations.map(location => location.name)"
                @update:text="(text, heading) => setBlockText(index, text, heading)"
                @enter="handleEnter"
                @toggle-type="openSwitcher"
                @backspace="handleBackspace"
                @delete="handleDelete"
                @arrow="handleArrow"
                @next="handleNext"
                @pick-shot="openShotPicker"
                @mention="openMention"
                @suggest="openCharacterPicker"
                @close="handleClose"
                @focus="activeIndex = $event"
              />
            </div>
          </Card>

          <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-1 text-[11.5px] text-muted">
            <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span class="inline-flex items-center gap-1.5">
                <Clock class="size-[1em]" :stroke-width="1.8" />
                {{ t('script.editor.duration.title') }}
              </span>
              <SceneDurationEstimate
                :reading-seconds="group.readingSeconds"
                :video-seconds="group.videoSeconds"
              />
            </span>
            <span class="shrink-0 tabular-nums">
              {{ t('script.editor.duration.chars', { count: numberFormat.format(group.chars) }) }}
            </span>
          </div>
        </div>
      </div>

      <p v-if="error" class="mt-3 px-1 text-[13px] text-danger">
        {{ error }}
        <button type="button" class="ml-1 cursor-pointer underline underline-offset-4" @click="flush">
          {{ t('script.editor.retryNow') }}
        </button>
      </p>

      <p v-if="selectedRange" class="mt-2 px-1 text-right text-[13px] text-muted">
        {{ t('script.editor.selectionStatus', { count: selectedRange.to - selectedRange.from + 1 }) }}
      </p>
    </div>

    <ScriptTypeMenu
      :open="Boolean(switcher)"
      :x="switcher?.x ?? 0"
      :y="switcher?.y ?? 0"
      :placement="switcher?.placement ?? 'above'"
      :highlighted="switcher?.highlighted ?? 0"
      :current-type="switcherType"
      @choose="applySwitcher"
      @highlight="highlightSwitcher"
    />

    <ScriptMentionMenu
      :open="Boolean(mention)"
      :x="mention?.x ?? 0"
      :y="mention?.y ?? 0"
      :characters="mentionCharacters"
      :create-name="mentionCreateName"
      :highlighted="mention?.highlighted ?? 0"
      @choose="chooseMention"
      @highlight="highlightMention"
    />

    <ScriptCharacterMenu
      :open="Boolean(characterPicker)"
      :x="characterPicker?.x ?? 0"
      :y="characterPicker?.y ?? 0"
      :placement="characterPicker?.placement ?? 'below'"
      :entries="pickerEntries"
      :query="pickerQuery"
      :highlighted="characterPicker?.highlighted ?? 0"
      @choose="chooseCharacter"
      @highlight="highlightCharacter"
    />

    <ShotPickerDialog
      :open="Boolean(shotPicker)"
      :selected="shotPicker?.selected ?? null"
      @update:open="(value) => { if (!value) shotPicker = null }"
      @choose="chooseShot"
    />
  </div>
</template>
