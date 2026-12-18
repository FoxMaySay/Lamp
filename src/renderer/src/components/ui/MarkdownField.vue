<script setup lang="ts">
/**
 * Markdown field: rendered text at rest, raw source while editing.
 *
 * Values here are Markdown more often than not (the story outline), so the syntax never shows by
 * itself: clicking the rendered text switches to a textarea with the caret on the clicked block, and
 * leaving the field renders it again. The block → source-line map lives in lib/markdown-blocks.
 */

import { renderMarkdownBlocks } from '@renderer/lib/markdown-blocks'
import { cn } from '@renderer/lib/utils'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    id?: string
    placeholder?: string
    ariaLabel?: string
    maxlength?: number
    rows?: number
    size?: 'sm' | 'md'
    showCounter?: boolean
  }>(),
  { rows: 7, size: 'sm', showCounter: true },
)

const model = defineModel<string>({ default: '' })

const FONT_REM: Record<'sm' | 'md', number> = { sm: 0.84, md: 1 }
const LINE_HEIGHT = 1.75

const root = ref<HTMLDivElement | null>(null)
const textarea = ref<HTMLTextAreaElement | null>(null)
const html = ref('')

const editing = ref(model.value.trim() === '')

const textClass = computed(() => (props.size === 'md'
  ? 'text-[14px]'
  : 'text-[13px]'))

const boxStyle = computed(() => ({
  minHeight: `calc(${props.rows} * ${FONT_REM[props.size] * LINE_HEIGHT}rem + 1.5rem)`,
}))

const remaining = computed(() => (props.maxlength === undefined || !props.showCounter
  ? null
  : props.maxlength - [...model.value].length))

const counterTone = computed(() => {
  if (remaining.value === null) {
    return ''
  }
  if (remaining.value <= 0) {
    return 'text-danger'
  }
  if (remaining.value <= 20) {
    return 'text-ink-soft'
  }
  return 'text-muted'
})

let renderId = 0

async function renderPreview(): Promise<void> {
  const id = ++renderId
  const rendered = await renderMarkdownBlocks(model.value)
  if (id === renderId) {
    html.value = rendered
  }
}

function offsetOfLine(source: string, line: number): number {
  const lines = source.split('\n')
  let offset = 0
  for (let index = 0; index < line && index < lines.length; index += 1) {
    offset += (lines[index]?.length ?? 0) + 1
  }
  return Math.min(offset, source.length)
}

async function startEditing(line: number | null = null): Promise<void> {
  editing.value = true
  await nextTick()
  const field = textarea.value
  if (!field) {
    return
  }
  field.focus()
  const offset = line === null
    ? model.value.length
    : offsetOfLine(model.value, line)
  field.setSelectionRange(offset, offset)
}

function onPreviewClick(event: MouseEvent): void {
  const block = event.target instanceof Element
    ? event.target.closest<HTMLElement>('[data-source-line]')
    : null
  void startEditing(Number(block?.dataset.sourceLine ?? 0))
}

function onPreviewKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') {
    return
  }
  event.preventDefault()
  void startEditing()
}

function onBlur(event: FocusEvent): void {
  const next = event.relatedTarget
  if (next instanceof Node && root.value?.contains(next)) {
    return
  }
  if (model.value.trim() === '') {
    return
  }
  editing.value = false
}

onMounted(() => {
  if (!editing.value) {
    void renderPreview()
  }
})

watch(editing, (value) => {
  if (!value) {
    void renderPreview()
  }
})
</script>

<template>
  <div ref="root">
    <textarea
      v-if="editing"
      :id="props.id"
      ref="textarea"
      v-model="model"
      :rows="props.rows"
      :placeholder="props.placeholder"
      :aria-label="props.ariaLabel"
      :maxlength="props.maxlength"
      :style="boxStyle"
      :class="
        cn(
          'block w-full resize-none rounded-xl bg-surface px-3.5 py-3 leading-[1.75] text-ink shadow-field transition-shadow outline-none placeholder:text-muted hover:shadow-field-hover focus:shadow-field-focus',
          textClass,
        )
      "
      @blur="onBlur"
    />

    <div
      v-else
      :id="props.id"
      :style="boxStyle"
      :class="
        cn(
          'cursor-text overflow-y-auto rounded-xl bg-surface px-3.5 py-3 leading-[1.75] text-ink shadow-field transition-shadow hover:shadow-field-hover',
          textClass,
          props.size === 'sm' ? 'max-h-64' : '',
        )
      "
      role="textbox"
      aria-readonly="true"
      aria-multiline="true"
      tabindex="0"
      :aria-label="props.ariaLabel"
      @click="onPreviewClick"
      @keydown="onPreviewKeydown"
    >
      <div class="md-body" v-html="html" />
    </div>

    <p
      v-if="remaining !== null && editing"
      class="mt-1.5 text-right font-mono text-[11px]"
      :class="counterTone"
    >
      {{ remaining }}
    </p>
  </div>
</template>

<style scoped>
.md-body {
  color: var(--ink-soft);
  overflow-wrap: break-word;
}

.md-body :deep(.md-block > :first-child) {
  margin-top: 0;
}

.md-body :deep(.md-blank) {
  height: 1.75em;
}

.md-body :deep(.md-block + .md-block) {
  margin-top: 0;
}

.md-body :deep(p),
.md-body :deep(ul),
.md-body :deep(ol),
.md-body :deep(blockquote),
.md-body :deep(pre),
.md-body :deep(table),
.md-body :deep(hr) {
  margin-top: 0;
}

.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3),
.md-body :deep(h4),
.md-body :deep(h5),
.md-body :deep(h6) {
  margin-top: 0;
  color: var(--ink);
  font-weight: 600;
  line-height: 1.4;
}

.md-body :deep(h1),
.md-body :deep(h2) {
  font-size: 1.15em;
}

.md-body :deep(h3),
.md-body :deep(h4),
.md-body :deep(h5),
.md-body :deep(h6) {
  font-size: 1.06em;
}

.md-body :deep(strong) {
  color: var(--ink);
  font-weight: 600;
}

.md-body :deep(em) {
  font-style: italic;
}

.md-body :deep(a) {
  color: var(--accent-soft-foreground);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.md-body :deep(ul),
.md-body :deep(ol) {
  padding-left: 1.25em;
}

.md-body :deep(ul) {
  list-style: disc;
}

.md-body :deep(ol) {
  list-style: decimal;
}

.md-body :deep(li) {
  margin-top: 0.2em;
}

.md-body :deep(li::marker) {
  color: var(--accent-soft-foreground);
}

.md-body :deep(li > ul),
.md-body :deep(li > ol) {
  margin-top: 0.2em;
}

.md-body :deep(blockquote) {
  border-left: 2px solid var(--accent);
  padding-left: 0.8em;
  color: var(--muted);
}

.md-body :deep(:not(pre) > code) {
  border-radius: 4px;
  background: var(--accent-soft);
  padding: 0.1em 0.35em;
  color: var(--accent-soft-foreground);
  font-family: var(--font-mono);
  font-size: 0.92em;
}

.md-body :deep(pre) {
  overflow-x: auto;
  border-radius: 8px;
  background: var(--surface-2);
  padding: 0.85em;
  font-family: var(--font-mono);
  font-size: 0.9em;
  line-height: 1.6;
}

.md-body :deep(pre code) {
  background: none;
  padding: 0;
  color: inherit;
  font-size: inherit;
}

.md-body :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92em;
}

.md-body :deep(th),
.md-body :deep(td) {
  border-bottom: 1px solid var(--line);
  padding: 0.4em 0.6em;
  text-align: left;
  vertical-align: top;
}

.md-body :deep(th) {
  color: var(--ink);
  font-weight: 600;
}

.md-body :deep(hr) {
  border: 0;
  border-top: 1px solid var(--line);
}
</style>
