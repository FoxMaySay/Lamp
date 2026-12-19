<script setup lang="ts">
/**
 * Inspiration note card: inline Markdown-aware preview, click-to-edit textarea and a bottom drag
 * handle that resizes the card height.
 *
 * Markdown is only rendered when `isMarkdownContent` detects syntax; plain notes keep their line
 * breaks. The dragged height is local while dragging and reported once on pointer release.
 */

import type { NoteDto } from '@shared/types'
import IconButton from '@renderer/components/ui/IconButton.vue'
import { renderMarkdownBlocks } from '@renderer/lib/markdown-blocks'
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
const html = ref('')
const dragHeight = ref<number | null>(null)
const resizing = ref(false)

let renderSeq = 0
let dragStartY = 0
let dragStartHeight = props.note.height

const markdown = computed(() => isMarkdownContent(props.note.content))
const displayHeight = computed(() => dragHeight.value ?? props.note.height)
const empty = computed(() => props.note.content.trim() === '')

async function renderPreview(): Promise<void> {
  const seq = ++renderSeq
  if (!markdown.value) {
    html.value = ''
    return
  }
  const rendered = await renderMarkdownBlocks(props.note.content)
  if (seq === renderSeq) {
    html.value = rendered
  }
}

watch(
  [
    () => props.note.content,
    markdown,
  ],
  () => {
    void renderPreview()
  },
  { immediate: true },
)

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
        <div v-else-if="markdown" class="note-markdown md-body" v-html="html" />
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

<style scoped>
.note-markdown {
  color: var(--ink-soft);
  overflow-wrap: break-word;
}

.note-markdown :deep(.md-block > :first-child) {
  margin-top: 0;
}

.note-markdown :deep(.md-block > :last-child) {
  margin-bottom: 0;
}

.note-markdown :deep(.md-blank) {
  height: 0.9em;
}

.note-markdown :deep(p),
.note-markdown :deep(ul),
.note-markdown :deep(ol),
.note-markdown :deep(blockquote),
.note-markdown :deep(pre),
.note-markdown :deep(table),
.note-markdown :deep(hr) {
  margin: 0.5em 0;
}

.note-markdown :deep(p:first-child) {
  margin-top: 0;
}

.note-markdown :deep(h1),
.note-markdown :deep(h2),
.note-markdown :deep(h3),
.note-markdown :deep(h4),
.note-markdown :deep(h5),
.note-markdown :deep(h6) {
  margin: 0.6em 0 0.3em;
  color: var(--ink);
  font-weight: 600;
  line-height: 1.4;
}

.note-markdown :deep(h1),
.note-markdown :deep(h2) {
  font-size: 1.15em;
}

.note-markdown :deep(h3),
.note-markdown :deep(h4),
.note-markdown :deep(h5),
.note-markdown :deep(h6) {
  font-size: 1.06em;
}

.note-markdown :deep(strong) {
  color: var(--ink);
  font-weight: 600;
}

.note-markdown :deep(em) {
  font-style: italic;
}

.note-markdown :deep(a) {
  color: var(--accent-soft-foreground);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.note-markdown :deep(ul),
.note-markdown :deep(ol) {
  padding-left: 1.25em;
}

.note-markdown :deep(ul) {
  list-style: disc;
}

.note-markdown :deep(ol) {
  list-style: decimal;
}

.note-markdown :deep(li) {
  margin-top: 0.2em;
}

.note-markdown :deep(li::marker) {
  color: var(--accent-soft-foreground);
}

.note-markdown :deep(blockquote) {
  border-left: 2px solid var(--accent);
  padding-left: 0.8em;
  color: var(--muted);
}

.note-markdown :deep(:not(pre) > code) {
  border-radius: 4px;
  background: var(--accent-soft);
  padding: 0.1em 0.35em;
  color: var(--accent-soft-foreground);
  font-family: var(--font-mono);
  font-size: 0.92em;
}

.note-markdown :deep(pre) {
  overflow-x: auto;
  border-radius: 8px;
  background: var(--surface-2);
  padding: 0.7em 0.8em;
  font-family: var(--font-mono);
  font-size: 0.9em;
  line-height: 1.6;
}

.note-markdown :deep(pre code) {
  background: none;
  padding: 0;
  color: inherit;
  font-size: inherit;
}

.note-markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92em;
}

.note-markdown :deep(th),
.note-markdown :deep(td) {
  border-bottom: 1px solid var(--line);
  padding: 0.4em 0.6em;
  text-align: left;
  vertical-align: top;
}

.note-markdown :deep(th) {
  color: var(--ink);
  font-weight: 600;
}

.note-markdown :deep(hr) {
  border: 0;
  border-top: 1px solid var(--line);
}
</style>
