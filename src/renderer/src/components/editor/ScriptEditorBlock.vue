<script setup lang="ts">
/**
 * Body block row: one block is one editable line, while scene blocks use the four-cell heading.
 *
 * A textarea keeps IME, undo and selection native; popover keys are captured by the parent, so this
 * component only handles in-line editing, Enter/Backspace/Arrow transitions and mention triggers.
 * Speaker runs draw an accent rail in the 20px gutter, and the gutter icon identifies the block type.
 */

import type { AppLocale, ScriptBlock, ScriptFormat, ShotType } from '@shared/types'
import type { SceneHeadingParts, SceneHeadingSlot } from '@shared/utils/script-blocks'
import { SCRIPT_BLOCK_ICONS } from '@renderer/utils/script-block-meta'
import { isParentheticalScriptText, parseSceneHeading, scriptCharacterName, splitScriptBracketedText, transitionPresets } from '@shared/utils/script-blocks'
import { X } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SceneHeading from './SceneHeading.vue'
import SceneHeadingPresets from './SceneHeadingPresets.vue'
import ShotBadge from './ShotBadge.vue'

const props = defineProps<{
  block: ScriptBlock
  index: number
  format: ScriptFormat
  sceneNumber: number
  autoSceneNumber: string
  focused: boolean
  selected: boolean
  focusRequest: { index: number, caret: number | 'start' | 'end', slot?: SceneHeadingSlot, autofill?: boolean } | null
  cue: { start: boolean, end: boolean } | null
  hoverCharacterId: string | null
  hoverCharacterName: string
  locations?: readonly string[]
}>()

const emit = defineEmits<{
  'update:text': [value: string, heading?: SceneHeadingParts]
  'enter': [payload: { index: number, caret: number }]
  'toggleType': [payload: { index: number, rect: DOMRect }]
  'backspace': [payload: { index: number, caret: number }]
  'delete': [payload: { index: number, caret: number }]
  'arrow': [payload: { index: number, direction: -1 | 1 }]
  'next': [index: number]
  'pickShot': [index: number]
  'mention': [payload: { index: number, query: string, start: number, caret: number, rect: DOMRect }]
  'suggest': [payload: { index: number, query: string, rect: DOMRect }]
  'close': [index: number]
  'focus': [index: number]
}>()

const { t, locale } = useI18n()

const field = ref<HTMLTextAreaElement | null>(null)
const headingField = ref<{ focusSlot: (slot: SceneHeadingSlot, options?: { presets?: boolean, autofill?: boolean }) => Promise<void> } | null>(null)

const activeLocale = computed<AppLocale>(() =>
  locale.value === 'en' || props.format === 'american'
    ? 'en'
    : 'zh',
)
const transitionItems = computed(() => transitionPresets(activeLocale.value))
const transitionOpen = ref(false)
const transitionHighlighted = ref(0)

const structured = computed(() => props.block.type === 'scene')
const american = computed(() => props.format === 'american')
const characterMirror = computed(() => props.block.type === 'character' && props.block.plain !== true)
const characterSegments = computed(() => characterMirror.value
  ? splitScriptBracketedText(props.block.text)
  : [])
const iconless = computed(() =>
  props.block.type === 'character'
  || props.block.type === 'dialogue',
)
const showGutter = computed(() => {
  if (props.block.plain === true) {
    return false
  }
  return !american.value || !iconless.value
})
const shotBadge = computed<ShotType | null>(() => {
  if (props.block.type !== 'shot' || !props.block.shot) {
    return null
  }
  return props.block.shot
})

type BlockMark = 'none' | 'blank' | 'number' | 'glyph' | 'elbow' | 'icon'

interface BlockLayout {
  row: string
  field: string
  mark: BlockMark
}

const LAYOUT_TEXT = 'text-[0.9rem] leading-[1.9]'
const AMERICAN_TEXT = 'font-courier text-[0.92rem] leading-[1.9] [&_textarea]:translate-y-[0.09em]'

const layout = computed<BlockLayout>(() => {
  if (props.block.plain === true) {
    return {
      row: american.value
        ? `${AMERICAN_TEXT} pl-7 text-ink`
        : `text-ink ${LAYOUT_TEXT}`,
      field: '',
      mark: 'none',
    }
  }
  if (american.value) {
    switch (props.block.type) {
      case 'scene':
        return {
          row: `${AMERICAN_TEXT} font-bold tracking-[0.02em] text-ink uppercase`,
          field: '',
          mark: 'number',
        }
      case 'shot':
        return {
          row: `${AMERICAN_TEXT} text-ink`,
          field: '',
          mark: 'glyph',
        }
      case 'action':
        return {
          row: `${AMERICAN_TEXT} text-ink`,
          field: '',
          mark: 'glyph',
        }
      case 'character':
        return {
          row: `${AMERICAN_TEXT} px-7 text-center font-bold text-ink uppercase`,
          field: 'text-center',
          mark: 'blank',
        }
      case 'dialogue':
        return isParentheticalScriptText(props.block.text)
          ? {
              row: `${AMERICAN_TEXT} px-[21%] text-center text-ink italic`,
              field: 'text-center',
              mark: 'elbow',
            }
          : {
              row: `${AMERICAN_TEXT} px-[21%] text-center text-ink`,
              field: 'text-center',
              mark: 'elbow',
            }
      case 'transition':
        return {
          row: `${AMERICAN_TEXT} font-bold text-ink uppercase`,
          field: 'text-right',
          mark: 'none',
        }
      case 'sound':
        return {
          row: `${AMERICAN_TEXT} text-muted italic`,
          field: '',
          mark: 'icon',
        }
      case 'subtitle':
        return {
          row: `${AMERICAN_TEXT} text-ink-soft uppercase`,
          field: '',
          mark: 'icon',
        }
      case 'note':
        return {
          row: `${AMERICAN_TEXT} text-muted italic`,
          field: '',
          mark: 'icon',
        }
      default:
        return {
          row: `${AMERICAN_TEXT} text-muted`,
          field: '',
          mark: 'blank',
        }
    }
  }
  switch (props.block.type) {
    case 'scene':
      return {
        row: `font-bold tracking-[0.06em] text-ink ${LAYOUT_TEXT}`,
        field: '',
        mark: 'number',
      }
    case 'shot':
      return {
        row: `text-ink ${LAYOUT_TEXT}`,
        field: '',
        mark: 'glyph',
      }
    case 'action':
      return {
        row: `text-ink ${LAYOUT_TEXT}`,
        field: '',
        mark: 'glyph',
      }
    case 'character':
      return {
        row: `font-bold tracking-[0.08em] text-ink ${LAYOUT_TEXT}`,
        field: '',
        mark: 'blank',
      }
    case 'dialogue':
      return {
        row: `pl-10 text-ink ${LAYOUT_TEXT}`,
        field: '',
        mark: 'elbow',
      }
    case 'transition':
      return {
        row: `font-semibold tracking-[0.08em] text-ink-soft ${LAYOUT_TEXT}`,
        field: 'text-right',
        mark: 'none',
      }
    case 'sound':
      return {
        row: `text-muted ${LAYOUT_TEXT}`,
        field: '',
        mark: 'icon',
      }
    case 'subtitle':
      return {
        row: `text-ink-soft ${LAYOUT_TEXT}`,
        field: '',
        mark: 'icon',
      }
    case 'note':
      return {
        row: `text-muted ${LAYOUT_TEXT}`,
        field: '',
        mark: 'icon',
      }
    default:
      return {
        row: `text-muted ${LAYOUT_TEXT}`,
        field: '',
        mark: 'blank',
      }
  }
})

const typeIcon = computed(() => SCRIPT_BLOCK_ICONS[props.block.type])

const iconAccent = computed(() =>
  props.block.type === 'action' || props.block.type === 'note',
)

const iconDimmed = computed(() =>
  props.block.type !== 'scene' && props.block.type !== 'action',
)

const showTypeIcon = computed(() => props.block.type !== 'dialogue')

const railStyle = computed(() => props.cue
  ? {
      top: props.cue.start ? '0px' : '-0.25rem',
      bottom: props.cue.end ? 'calc(100% - 0.35em)' : '-0.25rem',
    }
  : undefined)

const placeholder = computed(() => {
  if (!props.focused) {
    return ''
  }
  if (props.block.plain === true) {
    return t('script.editor.block.placeholderPlain')
  }
  if (props.block.type === 'shot' && shotBadge.value) {
    return t('script.editor.shot.textPlaceholder')
  }
  const type = props.block.type
  return `${t(`script.editor.blockTypes.${type}.label`)} · ${t(`script.editor.blockTypes.${type}.hint`)}`
})

const closable = computed(() => props.block.type === 'scene')

const tone = computed(() => props.selected
  ? 'bg-accent-soft'
  : props.focused ? 'bg-surface-2' : '')

let measuredWidth = 0

function resize(): void {
  const node = field.value
  if (!node) {
    return
  }
  node.style.height = 'auto'
  node.style.height = `${node.scrollHeight}px`
  measuredWidth = node.clientWidth
}

// Height is derived from soft-wrapped scrollHeight, so a width change (window or panel resize) must
// re-measure; height-only notifications are ignored to avoid a ResizeObserver feedback loop.
function observeWidth(node: HTMLTextAreaElement): () => void {
  if (typeof ResizeObserver === 'undefined') {
    return () => {}
  }
  const observer = new ResizeObserver(() => {
    const current = field.value
    if (current && Math.abs(current.clientWidth - measuredWidth) >= 0.5) {
      resize()
    }
  })
  observer.observe(node)
  return () => observer.disconnect()
}

watch(field, (node, _previous, onCleanup) => {
  measuredWidth = 0
  if (!node) {
    return
  }
  onCleanup(observeWidth(node))
})

function applyFocus(request: { index: number, caret: number | 'start' | 'end', slot?: SceneHeadingSlot, autofill?: boolean } | null): void {
  if (!request || request.index !== props.index) {
    return
  }
  if (structured.value) {
    void headingField.value?.focusSlot(request.slot ?? 'place', {
      presets: Boolean(request.slot),
      autofill: request.autofill !== false,
    })
    return
  }
  const node = field.value
  if (!node) {
    return
  }
  node.focus()
  const position = request.caret === 'start'
    ? 0
    : request.caret === 'end'
      ? node.value.length
      : Math.min(request.caret, node.value.length)
  node.setSelectionRange(position, position)
}

function focusSelf(): void {
  if (!structured.value) {
    field.value?.focus()
    return
  }
  const parts = parseSceneHeading(props.block.text, props.block.heading)
  const slot: SceneHeadingSlot = !parts.shot
    ? 'shot'
    : !parts.place
        ? 'place'
        : 'time'
  void headingField.value?.focusSlot(slot, { presets: true })
}

function transitionIndex(text: string): number {
  const index = transitionItems.value.indexOf(text.trim())
  return index >= 0
    ? index
    : 0
}

function openTransitions(): void {
  if (props.block.type !== 'transition' || props.block.plain === true || !field.value) {
    return
  }
  transitionHighlighted.value = transitionIndex(props.block.text)
  transitionOpen.value = true
}

function closeTransitions(): void {
  transitionOpen.value = false
}

function chooseTransition(index: number): void {
  const value = transitionItems.value[index]
  if (value === undefined) {
    return
  }
  transitionOpen.value = false
  emit('update:text', value)
  void nextTick(() => {
    const node = field.value
    if (!node || document.activeElement !== node) {
      return
    }
    node.setSelectionRange(node.value.length, node.value.length)
    resize()
  })
}

onMounted(() => {
  resize()
  applyFocus(props.focusRequest)
})

watch(() => props.block.text, () => void nextTick(resize))

watch(() => props.block.type, async (type) => {
  await nextTick()
  resize()
  if (type === 'character') {
    suggestCharacters('')
  }
  if (type === 'transition') {
    openTransitions()
  }
  else {
    closeTransitions()
  }
})

watch(() => props.block.text, (text) => {
  if (transitionOpen.value && props.block.type === 'transition') {
    transitionHighlighted.value = transitionIndex(text)
  }
})

watch(() => props.focusRequest, async () => {
  await nextTick()
  applyFocus(props.focusRequest)
})

function mentionQuery(text: string, caret: number): { query: string, start: number } | null {
  const before = text.slice(0, caret)
  const start = before.lastIndexOf('@')
  if (start < 0) {
    return null
  }
  const query = before.slice(start + 1)
  if (/\s/u.test(query)) {
    return null
  }
  if (start > 0 && !/[\s（(]/u.test(before[start - 1] ?? '')) {
    return null
  }
  return { query, start }
}

let pointerFocus = false

function suggestCharacters(query: string): void {
  const node = field.value
  if (!node || props.block.plain === true || props.block.type !== 'character') {
    return
  }
  emit('suggest', {
    index: props.index,
    query,
    rect: node.getBoundingClientRect(),
  })
}

function onFocus(): void {
  emit('focus', props.index)
  const byPointer = pointerFocus
  pointerFocus = false
  if (props.block.type === 'transition') {
    openTransitions()
    return
  }
  if (byPointer) {
    suggestCharacters('')
  }
}

function onPointerDown(): void {
  pointerFocus = true
}

function onFieldClick(): void {
  if (props.block.type === 'transition' && !transitionOpen.value) {
    openTransitions()
  }
}

function onBlur(): void {
  pointerFocus = false
  closeTransitions()
}

function onInput(event: Event): void {
  const node = event.target as HTMLTextAreaElement
  closeTransitions()
  resize()
  emit('update:text', node.value)

  const caret = node.selectionStart
  const found = mentionQuery(node.value, caret)
  if (found) {
    emit('mention', {
      index: props.index,
      query: found.query,
      start: found.start,
      caret,
      rect: node.getBoundingClientRect(),
    })
    return
  }
  suggestCharacters(node.value)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing) {
    return
  }
  const node = field.value
  if (!node) {
    return
  }

  if (props.block.type === 'transition' && transitionOpen.value) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const total = transitionItems.value.length
      if (total > 0) {
        const delta = event.key === 'ArrowDown'
          ? 1
          : -1
        transitionHighlighted.value = (transitionHighlighted.value + delta + total) % total
      }
      return
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      chooseTransition(transitionHighlighted.value)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeTransitions()
      return
    }
    if (event.key === 'Tab' || event.key.length === 1 || event.key === 'Backspace') {
      closeTransitions()
    }
  }

  if (event.key === 'Tab') {
    event.preventDefault()
    emit('toggleType', {
      index: props.index,
      rect: node.getBoundingClientRect(),
    })
    return
  }

  if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
    event.preventDefault()
    emit('enter', { index: props.index, caret: node.selectionStart })
    return
  }

  if (event.key === 'Backspace' && node.selectionStart === 0 && node.selectionEnd === 0) {
    event.preventDefault()
    emit('backspace', { index: props.index, caret: 0 })
    return
  }

  if (event.key === 'Delete' && node.selectionStart === node.value.length && node.selectionEnd === node.value.length) {
    event.preventDefault()
    emit('delete', { index: props.index, caret: node.selectionStart })
    return
  }

  if (event.key === 'ArrowUp' && node.selectionStart === 0 && node.selectionEnd === 0) {
    event.preventDefault()
    emit('arrow', { index: props.index, direction: -1 })
    return
  }

  if (event.key === 'ArrowDown' && node.selectionStart === node.value.length && node.selectionEnd === node.value.length) {
    event.preventDefault()
    emit('arrow', { index: props.index, direction: 1 })
  }
}
</script>

<template>
  <div
    :data-block-index="props.index"
    :data-character-id="props.block.characterId ?? props.hoverCharacterId ?? undefined"
    :data-character-name="(props.block.type === 'character' && props.block.plain !== true
      ? scriptCharacterName(props.block.text)
      : props.hoverCharacterName) || undefined"
    class="group relative"
    :class="[layout.row, closable ? 'pr-7' : '']"
    @click.self="focusSelf()"
  >
    <div class="flex min-h-[1lh] items-start gap-2 rounded-md transition-colors" :class="tone" @click.self="focusSelf()">
      <span
        v-if="showGutter"
        :data-mark="layout.mark"
        class="relative flex w-5 shrink-0 justify-center self-stretch select-none"
        aria-hidden="true"
      >
        <template v-if="props.cue && layout.mark === 'elbow'">
          <span
            data-cue-rail
            class="pointer-events-none absolute left-0 w-[2px] bg-accent-line"
            :style="railStyle"
          />
          <span
            data-cue-elbow
            class="pointer-events-none absolute top-[0.35em] left-0 h-[0.55em] w-5 rounded-bl-[7px] border-b-2 border-l-2 border-accent-line"
          />
        </template>

        <span
          v-if="showTypeIcon"
          class="relative flex h-[1.9em] items-center"
          :class="layout.mark === 'elbow' ? 'w-full justify-end' : 'justify-center'"
        >
          <span
            v-if="props.block.type === 'action'"
            class="shrink-0 text-[0.8125rem] font-semibold leading-none text-accent"
          >△</span>
          <component
            :is="typeIcon"
            v-else
            class="size-3.5 shrink-0"
            :class="[iconAccent ? 'text-accent-soft-foreground' : 'text-muted', iconDimmed ? 'opacity-30' : '']"
            :stroke-width="1.8"
          />
        </span>
      </span>

      <ShotBadge
        v-if="shotBadge"
        :shot="shotBadge"
        @pick="emit('pickShot', props.index)"
      />

      <SceneHeading
        v-if="structured"
        ref="headingField"
        :text="props.block.text"
        :auto-number="props.autoSceneNumber"
        :stored-parts="props.block.heading"
        :format="props.format"
        :locations="props.locations ?? []"
        :class="american ? 'font-courier uppercase [&_input]:tracking-normal' : ''"
        @update:text="(value, parts) => emit('update:text', value, parts)"
        @focus="emit('focus', props.index)"
        @next="emit('next', props.index)"
        @backspace="emit('backspace', { index: props.index, caret: 0 })"
      />

      <div v-else class="relative min-w-0 flex-1">
        <div
          v-if="characterMirror"
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words"
          :class="[layout.field, american ? 'translate-y-[0.09em]' : '']"
        >
          <template v-for="(segment, segmentIndex) in characterSegments" :key="segmentIndex">
            <span :class="segment.bracketed ? 'font-normal opacity-50' : undefined">{{ segment.text }}</span>
          </template>
        </div>
        <textarea
          ref="field"
          :value="props.block.text"
          rows="1"
          spellcheck="false"
          autocapitalize="off"
          autocomplete="off"
          :placeholder="placeholder"
          :aria-label="t(`script.editor.blockTypes.${props.block.type}.label`)"
          class="block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted"
          :class="[layout.field, characterMirror ? 'relative text-transparent [caret-color:var(--ink)]' : '']"
          @input="onInput"
          @keydown="onKeydown"
          @pointerdown="onPointerDown"
          @click="onFieldClick"
          @focus="onFocus"
          @blur="onBlur"
        />
      </div>
    </div>

    <SceneHeadingPresets
      v-if="props.block.type === 'transition' && props.block.plain !== true"
      :open="transitionOpen"
      :items="transitionItems"
      :highlighted="transitionHighlighted"
      align="right"
      @choose="chooseTransition"
      @highlight="transitionHighlighted = $event"
    />

    <button
      v-if="closable"
      type="button"
      data-scene-close
      class="absolute top-1 right-0 grid size-6 cursor-pointer place-items-center rounded-md text-muted opacity-100 transition-[opacity,background,color] hover:bg-fill hover:text-ink lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
      :aria-label="t('script.editor.block.closeScene')"
      :title="t('script.editor.block.closeScene')"
      @click="emit('close', props.index)"
    >
      <X class="size-3.5" :stroke-width="1.8" />
    </button>
  </div>
</template>
