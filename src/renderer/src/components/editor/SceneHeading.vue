<script setup lang="ts">
/**
 * Four-cell scene heading editor: number, shot size, location and time.
 *
 * Parse and compose rules live in shared utils; this component only owns keyboard navigation,
 * preset cycling and focus. Presets are shortcuts rather than a whitelist, Tab/Enter move between
 * cells, and Backspace in an empty cell steps backward or asks the parent to remove the block.
 * Programmatic focus can skip number autofill so history restoration never commits a new edit.
 */

import type { AppLocale, ScriptFormat } from '@shared/types'
import type { SceneHeadingParts, SceneHeadingPreset, SceneHeadingSlot } from '@shared/utils/script-blocks'
import type { Ref } from 'vue'
import {
  composeSceneHeading,
  parseSceneHeading,
  SCENE_SHOT_PRESET_OPTIONS,
  SCENE_TIME_PRESET_OPTIONS,
  sceneHeadingPresets,
} from '@shared/utils/script-blocks'
import { ChevronsUpDown } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SceneHeadingPresets from './SceneHeadingPresets.vue'

type SlotKey = SceneHeadingSlot
type PresetSlot = 'shot' | 'time'

const props = defineProps<{
  text: string
  autoNumber: string
  storedParts?: SceneHeadingParts | null
  format?: ScriptFormat
}>()

const emit = defineEmits<{
  'update:text': [value: string, parts: SceneHeadingParts]
  'focus': []
  'next': []
  'backspace': []
}>()

const SLOTS: readonly SlotKey[] = ['number', 'shot', 'place', 'time']

const slotClass = 'rounded bg-transparent px-1 font-bold tracking-[0.06em] text-ink outline-none transition-colors placeholder:font-normal placeholder:tracking-normal placeholder:text-muted hover:bg-fill focus:bg-surface-2'

const numberField = ref<HTMLInputElement | null>(null)
const shotField = ref<HTMLInputElement | null>(null)
const placeField = ref<HTMLInputElement | null>(null)
const timeField = ref<HTMLInputElement | null>(null)

const slotFields: Record<SlotKey, Ref<HTMLInputElement | null>> = {
  number: numberField,
  shot: shotField,
  place: placeField,
  time: timeField,
}

const presetOptions: Record<PresetSlot, readonly SceneHeadingPreset[]> = {
  shot: SCENE_SHOT_PRESET_OPTIONS,
  time: SCENE_TIME_PRESET_OPTIONS,
}

const draft = ref<SceneHeadingParts>(parseSceneHeading(props.text, props.storedParts))
const openSlot = ref<PresetSlot | null>(null)
const highlighted = ref(0)
let presetBackup = ''
let pulseFirst = false
let numberSettled = Boolean(draft.value.number)
let suppressAutofill = false
const { t, locale } = useI18n()

const activeLocale = computed<AppLocale>(() =>
  locale.value === 'en' || props.format === 'american'
    ? 'en'
    : 'zh',
)

const presets = computed<Record<PresetSlot, readonly string[]>>(() => ({
  shot: sceneHeadingPresets('shot', activeLocale.value),
  time: sceneHeadingPresets('time', activeLocale.value),
}))

function presetLabel(option: SceneHeadingPreset): string {
  return activeLocale.value === 'en'
    ? option.en
    : option.zh
}

function presetIndex(slot: PresetSlot, value: string): number {
  const list = presets.value[slot]
  const exact = list.indexOf(value)
  if (exact >= 0) {
    return exact
  }
  const lookup = value.trim().toLowerCase()
  const matched = presetOptions[slot].find(option =>
    option.zh.toLowerCase() === lookup || option.en.toLowerCase() === lookup,
  )
  return matched
    ? list.indexOf(presetLabel(matched))
    : -1
}

watch(() => props.text, (text) => {
  if (composeSceneHeading(draft.value) === text.trim()) {
    return
  }
  draft.value = parseSceneHeading(text, props.storedParts)
  numberSettled = Boolean(draft.value.number)
})

function commit(): void {
  const next = composeSceneHeading(draft.value)
  if (next === props.text.trim()) {
    return
  }
  emit('update:text', next, { ...draft.value })
}

function fillNumber(): void {
  if (suppressAutofill || numberSettled || !props.autoNumber) {
    return
  }
  numberSettled = true
  if (draft.value.number) {
    return
  }
  draft.value = { ...draft.value, number: props.autoNumber }
  commit()
}

function openPresets(slot: PresetSlot): void {
  presetBackup = draft.value[slot]
  openSlot.value = slot
  const index = presetIndex(slot, draft.value[slot])
  pulseFirst = index < 0
  highlighted.value = index < 0
    ? 0
    : index
}

function closePresets(): void {
  openSlot.value = null
}

function choosePreset(slot: PresetSlot, index: number): void {
  const value = presets.value[slot][index]
  if (value === undefined) {
    return
  }
  draft.value = { ...draft.value, [slot]: value }
  commit()
  closePresets()
  moveSlot(slot, 1)
}

function cyclePreset(slot: PresetSlot, delta: -1 | 1): void {
  if (openSlot.value !== slot) {
    openPresets(slot)
  }

  if (pulseFirst) {
    pulseFirst = false
  }
  else {
    const total = presets.value[slot].length
    highlighted.value = (highlighted.value + delta + total) % total
  }

  const value = presets.value[slot][highlighted.value]
  if (value === undefined) {
    return
  }
  draft.value = { ...draft.value, [slot]: value }
  commit()
}

async function focusSlot(slot: SlotKey, options: { presets?: boolean, autofill?: boolean } = {}): Promise<void> {
  const node = slotFields[slot].value
  if (!node) {
    return
  }
  const autofill = options.autofill !== false
  if (autofill) {
    fillNumber()
  }
  suppressAutofill = !autofill
  node.focus()
  suppressAutofill = false
  node.setSelectionRange(node.value.length, node.value.length)
  if (!options.presets) {
    closePresets()
    return
  }
  await nextTick()
  if (openSlot.value === null && document.activeElement === node) {
    openPresets(slot as PresetSlot)
  }
}

function moveSlot(slot: SlotKey, delta: -1 | 1): void {
  const next = SLOTS[SLOTS.indexOf(slot) + delta]
  if (!next) {
    if (delta > 0) {
      emit('next')
    }
    return
  }
  void focusSlot(next, { presets: next === 'shot' || next === 'time' })
}

function onSlotInput(slot: SlotKey, event: Event): void {
  const node = event.target as HTMLInputElement
  const value = slot === 'number'
    ? node.value.replace(/\D+/gu, '').slice(0, 3)
    : node.value
  if (value !== node.value) {
    node.value = value
  }
  closePresets()
  draft.value = { ...draft.value, [slot]: value }
  commit()
}

function onSlotFocus(): void {
  fillNumber()
  emit('focus')
}

function onSlotClick(slot: SlotKey): void {
  if (slot !== 'shot' && slot !== 'time') {
    return
  }
  if (openSlot.value !== slot) {
    openPresets(slot)
  }
}

function onSlotBlur(): void {
  closePresets()
}

function onSlotKeydown(slot: SlotKey, event: KeyboardEvent): void {
  if (event.isComposing) {
    return
  }
  const presetSlot = slot === 'shot' || slot === 'time'
    ? slot
    : null

  if (event.key === 'Tab') {
    event.preventDefault()
    moveSlot(slot, event.shiftKey
      ? -1
      : 1)
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    if (presetSlot && openSlot.value !== presetSlot && draft.value[presetSlot] === '') {
      openPresets(presetSlot)
      return
    }
    moveSlot(slot, 1)
    return
  }

  if (presetSlot && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    cyclePreset(presetSlot, event.key === 'ArrowDown'
      ? 1
      : -1)
    return
  }

  if (event.key === 'Escape') {
    if (!presetSlot || openSlot.value !== presetSlot) {
      return
    }
    event.preventDefault()
    draft.value = { ...draft.value, [presetSlot]: presetBackup }
    commit()
    closePresets()
    return
  }

  if (event.key === 'Backspace' && draft.value[slot] === '') {
    event.preventDefault()
    if (slot === 'number') {
      emit('backspace')
    }
    else {
      moveSlot(slot, -1)
    }
  }
}

defineExpose({ focusSlot })
</script>

<template>
  <div class="flex w-full flex-wrap items-baseline gap-x-1">
    <input
      ref="numberField"
      :value="draft.number"
      type="text"
      inputmode="numeric"
      placeholder="00"
      :aria-label="t('script.editor.sceneHeading.numberAriaLabel')"
      class="w-[2.9em] shrink-0 text-center"
      :class="slotClass"
      @input="onSlotInput('number', $event)"
      @focus="onSlotFocus"
      @blur="onSlotBlur"
      @keydown="onSlotKeydown('number', $event)"
    >

    <div class="relative shrink-0">
      <input
        ref="shotField"
        :value="draft.shot"
        type="text"
        :placeholder="t('script.editor.sceneHeading.shot')"
        :aria-label="t('script.editor.sceneHeading.shot')"
        aria-haspopup="listbox"
        :aria-expanded="openSlot === 'shot'"
        class="min-w-[5.2em] pr-4 [field-sizing:content]"
        :class="slotClass"
        @input="onSlotInput('shot', $event)"
        @click="onSlotClick('shot')"
        @focus="onSlotFocus"
        @blur="onSlotBlur"
        @keydown="onSlotKeydown('shot', $event)"
      >
      <ChevronsUpDown
        class="pointer-events-none absolute top-1/2 right-1 size-3 -translate-y-1/2 text-muted"
        :stroke-width="1.8"
        aria-hidden="true"
      />
      <SceneHeadingPresets
        :open="openSlot === 'shot'"
        :items="presets.shot"
        :highlighted="highlighted"
        @choose="choosePreset('shot', $event)"
        @highlight="highlighted = $event"
      />
    </div>

    <input
      ref="placeField"
      :value="draft.place"
      type="text"
      :placeholder="t('script.editor.sceneHeading.place')"
      :aria-label="t('script.editor.sceneHeading.place')"
      class="min-w-[7em] max-w-[18em] flex-1"
      :class="slotClass"
      @input="onSlotInput('place', $event)"
      @focus="onSlotFocus"
      @blur="onSlotBlur"
      @keydown="onSlotKeydown('place', $event)"
    >

    <div class="relative shrink-0">
      <input
        ref="timeField"
        :value="draft.time"
        type="text"
        :placeholder="t('script.editor.sceneHeading.time')"
        :aria-label="t('script.editor.sceneHeading.time')"
        aria-haspopup="listbox"
        :aria-expanded="openSlot === 'time'"
        class="min-w-[4.4em] pr-4 [field-sizing:content]"
        :class="slotClass"
        @input="onSlotInput('time', $event)"
        @click="onSlotClick('time')"
        @focus="onSlotFocus"
        @blur="onSlotBlur"
        @keydown="onSlotKeydown('time', $event)"
      >
      <ChevronsUpDown
        class="pointer-events-none absolute top-1/2 right-1 size-3 -translate-y-1/2 text-muted"
        :stroke-width="1.8"
        aria-hidden="true"
      />
      <SceneHeadingPresets
        :open="openSlot === 'time'"
        :items="presets.time"
        :highlighted="highlighted"
        @choose="choosePreset('time', $event)"
        @highlight="highlighted = $event"
      />
    </div>
  </div>
</template>
