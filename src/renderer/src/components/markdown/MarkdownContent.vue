<script setup lang="ts">
/**
 * Rendered Markdown blocks for preview surfaces: note cards and the task description pane.
 *
 * Rendering happens in markdown-it on demand and is sequence-guarded, so a slow parse can never
 * overwrite the result of a newer edit. Blank source lines map to one line-height spacer so the
 * rendered and editing line grids stay aligned.
 */

import { renderMarkdownBlocks } from '@renderer/lib/markdown-blocks'
import { ref, watch } from 'vue'

const props = defineProps<{
  content: string
  variant?: 'task'
}>()

const html = ref('')
let renderSeq = 0

async function render(): Promise<void> {
  const seq = ++renderSeq
  const rendered = await renderMarkdownBlocks(props.content, props.variant === 'task')
  if (seq === renderSeq) {
    html.value = rendered
  }
}

watch(
  () => [props.content, props.variant],
  () => {
    void render()
  },
  { immediate: true },
)
</script>

<template>
  <div class="md-content" :class="{ 'md-task': variant === 'task' }" v-html="html" />
</template>

<style scoped>
.md-content {
  color: var(--ink-soft);
  overflow-wrap: break-word;
}

.md-content :deep(.md-block > :first-child) {
  margin-top: 0;
}

.md-content :deep(.md-block > :last-child) {
  margin-bottom: 0;
}

.md-content :deep(.md-blank) {
  height: 1lh;
}

.md-content :deep(p),
.md-content :deep(ul),
.md-content :deep(ol),
.md-content :deep(blockquote),
.md-content :deep(pre),
.md-content :deep(table),
.md-content :deep(hr) {
  margin: 0.5em 0;
}

.md-content :deep(p:first-child) {
  margin-top: 0;
}

.md-content :deep(h1),
.md-content :deep(h2),
.md-content :deep(h3),
.md-content :deep(h4),
.md-content :deep(h5),
.md-content :deep(h6) {
  margin: 0.6em 0 0.3em;
  color: var(--ink);
  font-weight: 600;
  line-height: inherit;
}

.md-content :deep(h1),
.md-content :deep(h2) {
  font-size: 1.15em;
}

.md-content :deep(h3),
.md-content :deep(h4),
.md-content :deep(h5),
.md-content :deep(h6) {
  font-size: 1.06em;
}

.md-content :deep(strong) {
  color: var(--ink);
  font-weight: 600;
}

.md-content :deep(em) {
  font-style: italic;
}

.md-content :deep(a) {
  color: var(--accent-soft-foreground);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.md-content :deep(ul),
.md-content :deep(ol) {
  padding-left: 1.25em;
}

.md-content :deep(ul) {
  list-style: disc;
}

.md-content :deep(ol) {
  list-style: decimal;
}

.md-content :deep(li) {
  margin-top: 0;
}

.md-content :deep(li::marker) {
  color: var(--accent-soft-foreground);
}

.md-content :deep(blockquote) {
  border-left: 2px solid var(--accent);
  padding-left: 0.8em;
  color: var(--muted);
}

.md-content :deep(:not(pre) > code) {
  border-radius: 4px;
  background: var(--accent-soft);
  padding: 0.1em 0.35em;
  color: var(--accent-soft-foreground);
  font-size: 0.92em;
}

.md-content :deep(pre) {
  overflow-x: auto;
  border-radius: 8px;
  background: var(--surface-2);
  padding: 0.7em 0.8em;
  font-size: 0.9em;
  line-height: 1.6;
}

.md-content :deep(pre code) {
  background: none;
  padding: 0;
  color: inherit;
  font-size: inherit;
}

.md-content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92em;
}

.md-content :deep(th),
.md-content :deep(td) {
  border-bottom: 1px solid var(--line);
  padding: 0.4em 0.6em;
  text-align: left;
  vertical-align: top;
}

.md-content :deep(th) {
  color: var(--ink);
  font-weight: 600;
}

.md-content :deep(hr) {
  border: 0;
  border-top: 1px solid var(--line);
}

.md-task {
  color: inherit;
  overflow-wrap: anywhere;
}

.md-task :deep(:is(p, ul, ol, li, blockquote, pre, table, hr, h1, h2, h3, h4, h5, h6)) {
  margin: 0;
  line-height: inherit;
}

.md-task :deep(:is(h1, h2)) {
  font-size: 16px;
}

.md-task :deep(:is(h3, h4, h5, h6, pre, table)) {
  font-size: inherit;
}

.md-task :deep(:is(ul, ol)) {
  padding-inline-start: calc(var(--spacing) * 6);
}

.md-task :deep(ul ul) {
  list-style-type: circle;
}

.md-task :deep(blockquote) {
  border-inline-start: 2px solid var(--line-strong);
  padding-inline-start: calc(var(--spacing) * 3);
  color: var(--ink-soft);
}

.md-task :deep(:not(pre) > code) {
  background: var(--surface-2);
  padding: 0 var(--spacing);
  color: var(--ink);
  font-size: inherit;
}

.md-task :deep(pre) {
  padding: calc(var(--spacing) * 3);
}

.md-task :deep(:is(pre, code)) {
  font-family: ui-monospace, monospace;
}

.md-task :deep(.md-block:has(table)) {
  overflow-x: auto;
}

.md-task :deep(:is(th, td)) {
  border: 1px solid var(--line);
  padding: var(--spacing) calc(var(--spacing) * 3);
}

.md-task :deep(th) {
  background: var(--surface-2);
}

.md-task :deep(hr) {
  height: 1lh;
}
</style>
