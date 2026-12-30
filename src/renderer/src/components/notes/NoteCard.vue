<script setup lang="ts">
/**
 * Inspiration note card: inline Markdown-aware preview, click-to-edit textarea and a bottom drag
 * handle that resizes the card height.
 *
 * Markdown is only rendered when `isMarkdownContent` detects syntax; plain notes keep their line
 * breaks. The dragged height is local while dragging and reported once on pointer release.
 */

import type { NoteDto } from '@shared/types'
import MarkdownContent from '@renderer/components/markdown/MarkdownContent.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import { isMarkdownContent } from '@renderer/lib/markdown-detect'
import { cn } from '@renderer/lib/utils'
import { NOTE_CONTENT_MAX_LENGTH, NOTE_HEIGHT_MAX, NOTE_HEIGHT_MIN } from '@shared/types'
import { GripHorizontal, Pin, PinOff, Trash2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  note: NoteDto
  editing: boolean
}>()

const emit = defineEmits<{
  edit: []
  save: [content: string]
  cancel: []
  remove: []
  resize: [height: number]
  togglePin: []
}>()

const { t } = useI18n()

const draft = ref(props.note.content)
const textarea = ref<HTMLTextAreaElement | null>(null)
const dragHeight = ref<number | null>(null)
const resizing = ref(false)

let dragStartY = 0
let dragStartHeight = props.note.height

const markdown = computed(() => isMarkdownContent(props.note.content))
const displayHeight = computed(() => dragHeight.value ?? props.note.height)
const empty = computed(() => props.note.content.trim() === '')

watch(
  () => props.editing,
  async (editing) => {
    if (!editing) {
      return
    }
    draft.value = props.note.content
    await nextTick()
    const field = textarea.value
    if (field) {
      field.focus()
      field.setSelectionRange(field.value.length, field.value.length)
    }
  },
  { immediate: true },
)

watch(
  () => props.note.height,
  () => {
    dragHeight.value = null
  },
)

function commit(): void {
  if (draft.value === props.note.content) {
    emit('cancel')
    return
  }
  emit('save', draft.value)
}

function onBlur(event: FocusEvent): void {
  const next = event.relatedTarget
  if (next instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(next)) {
    return
  }
  commit()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('cancel')
    return
  }
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    commit()
  }
}

function clampHeight(value: number): number {
  return Math.min(NOTE_HEIGHT_MAX, Math.max(NOTE_HEIGHT_MIN, Math.round(value)))
}

function onResizeStart(event: PointerEvent): void {
  if (props.editing || event.button !== 0) {
    return
  }
  event.preventDefault()
  const handle = event.currentTarget
  if (handle instanceof HTMLElement) {
    handle.setPointerCapture(event.pointerId)
  }
  dragStartY = event.clientY
  dragStartHeight = props.note.height
  dragHeight.value = props.note.height
  resizing.value = true
}

function onResizeMove(event: PointerEvent): void {
  if (!resizing.value) {
    return
  }
  dragHeight.value = clampHeight(dragStartHeight + event.clientY - dragStartY)
}

function onResizeEnd(event: PointerEvent): void {
  if (!resizing.value) {
    return
  }
  resizing.value = false
  const handle = event.currentTarget
  if (handle instanceof HTMLElement && handle.hasPointerCapture(event.pointerId)) {
    handle.releasePointerCapture(event.pointerId)
  }
  const height = dragHeight.value ?? props.note.height
  if (height !== props.note.height) {
    emit('resize', height)
  }
  else {
    dragHeight.value = null
  }
}
</script>

<template>
  <div class="group relative break-inside-avoid pt-7">
    <div class="absolute top-0 right-1 flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
      <IconButton
        :label="props.note.pinned ? t('app.inspiration.unpin') : t('app.inspiration.pin')"
        class="size-7"
        :class="props.note.pinned ? 'text-accent-soft-foreground' : undefined"
        :pressed="props.note.pinned"
        @click="emit('togglePin')"
      >
        <PinOff v-if="props.note.pinned" class="size-3.5" :stroke-width="1.8" />
        <Pin v-else class="size-3.5" :stroke-width="1.8" />
      </IconButton>
      <IconButton
        :label="t('app.inspiration.delete')"
        class="size-7"
        @click="emit('remove')"
      >
        <Trash2 class="size-3.5" :stroke-width="1.8" />
      </IconButton>
    </div>

    <article
      :class="
        cn(
          'relative flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-soft transition-shadow',
          resizing ? 'select-none shadow-overlay' : 'hover:shadow-overlay',
          (props.editing || props.note.pinned) && 'border-accent',
        )
      "
      :style="{ height: `${displayHeight}px` }"
    >
      <textarea
        v-if="props.editing"
        ref="textarea"
        v-model="draft"
        :maxlength="NOTE_CONTENT_MAX_LENGTH"
        :placeholder="t('app.inspiration.placeholder')"
        :aria-label="t('app.inspiration.editorAria')"
        class="min-h-0 flex-1 resize-none bg-transparent px-3.5 pt-3.5 pb-2 text-[13px] leading-6 text-ink outline-none placeholder:text-muted"
        @blur="onBlur"
        @keydown="onKeydown"
      />

      <div
        v-else
        class="min-h-0 flex-1 cursor-text overflow-y-auto px-3.5 pt-3.5 pb-2 text-[13px] leading-6 text-ink-soft"
        role="textbox"
        aria-readonly="true"
        aria-multiline="true"
        tabindex="0"
        :aria-label="t('app.inspiration.editorAria')"
        @click="emit('edit')"
        @keydown.enter.prevent="emit('edit')"
      >
        <p v-if="empty" class="text-muted">
          {{ t('app.inspiration.placeholder') }}
        </p>
        <MarkdownContent v-else-if="markdown" :content="props.note.content" />
        <p v-else class="whitespace-pre-wrap break-words">
          {{ props.note.content }}
        </p>
      </div>

      <div
        class="flex h-4 shrink-0 touch-none items-center justify-center text-muted/60 transition-colors hover:text-muted"
        :class="props.editing ? 'cursor-default' : 'cursor-row-resize'"
        role="separator"
        aria-orientation="horizontal"
        :aria-label="t('app.inspiration.resizeAria')"
        @pointerdown="onResizeStart"
        @pointermove="onResizeMove"
        @pointerup="onResizeEnd"
        @pointercancel="onResizeEnd"
      >
        <GripHorizontal class="size-3.5" :stroke-width="1.8" />
      </div>
    </article>
  </div>
</template>
