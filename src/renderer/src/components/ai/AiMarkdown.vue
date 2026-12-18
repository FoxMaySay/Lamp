<script setup lang="ts">
/**
 * Assistant reply rendered as Markdown, with a caret while it is still being written.
 *
 * Parsing is throttled because a reply arrives in chunks several times a second; once streaming ends
 * the last content is rendered unthrottled so nothing is left behind.
 */

import { renderMarkdownBlocks } from '@renderer/lib/markdown-blocks'
import { useThrottleFn } from '@vueuse/core'
import { ref, watch } from 'vue'

const props = defineProps<{
  content: string
  streaming?: boolean
}>()

const html = ref('')
let renderSeq = 0

async function renderNow(): Promise<void> {
  const seq = ++renderSeq
  const rendered = await renderMarkdownBlocks(props.content)
  if (seq === renderSeq)
    html.value = rendered
}

const renderThrottled = useThrottleFn(renderNow, 80, true)

watch(() => props.content, () => {
  if (props.streaming)
    renderThrottled()
  else
    void renderNow()
}, { immediate: true })

watch(() => props.streaming, (streaming) => {
  if (!streaming)
    void renderNow()
})
</script>

<template>
  <div class="ai-markdown">
    <div class="md-body" v-html="html" />
    <span v-if="streaming" class="ai-caret" aria-hidden="true" />
  </div>
</template>

<style scoped>
.ai-markdown {
  font-size: 0.875rem;
  line-height: 1.75;
  color: var(--ink-soft);
  overflow-wrap: break-word;
}

.ai-markdown :deep(.md-body) {
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}

.ai-markdown :deep(.md-block > :first-child) {
  margin-top: 0;
}

.ai-markdown :deep(.md-block > :last-child) {
  margin-bottom: 0;
}

.ai-markdown :deep(.md-blank) {
  height: 0.6em;
}

.ai-markdown :deep(p) {
  margin: 0.4em 0;
}

.ai-markdown :deep(h1),
.ai-markdown :deep(h2),
.ai-markdown :deep(h3),
.ai-markdown :deep(h4) {
  margin: 0.7em 0 0.35em;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ink);
}

.ai-markdown :deep(h1) {
  font-size: 1.0625rem;
}

.ai-markdown :deep(h2) {
  font-size: 1rem;
}

.ai-markdown :deep(h3),
.ai-markdown :deep(h4) {
  font-size: 0.9375rem;
}

.ai-markdown :deep(ul),
.ai-markdown :deep(ol) {
  margin: 0.4em 0;
  padding-left: 1.15em;
}

.ai-markdown :deep(ul) {
  list-style: disc;
}

.ai-markdown :deep(ol) {
  list-style: decimal;
}

.ai-markdown :deep(li) {
  margin: 0.15em 0;
}

.ai-markdown :deep(blockquote) {
  margin: 0.5em 0;
  padding-left: 0.7em;
  border-left: 2px solid var(--accent-line);
  color: var(--muted);
}

.ai-markdown :deep(strong) {
  font-weight: 700;
  color: var(--ink);
}

.ai-markdown :deep(em) {
  font-style: italic;
}

.ai-markdown :deep(a) {
  color: var(--accent-soft-foreground);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.ai-markdown :deep(code) {
  padding: 0.1em 0.3em;
  border-radius: 4px;
  background: var(--surface-2);
  font-family: var(--font-mono);
  font-size: 0.8125rem;
}

.ai-markdown :deep(pre) {
  margin: 0.5em 0;
  padding: 0.6em 0.7em;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--canvas);
}

.ai-markdown :deep(pre code) {
  padding: 0;
  background: transparent;
}

.ai-markdown :deep(hr) {
  margin: 0.8em 0;
  border: 0;
  border-top: 1px solid var(--line);
}

.ai-caret {
  display: inline-block;
  width: 2px;
  height: 0.95em;
  margin-left: 1px;
  translate: 0 0.15em;
  background: var(--accent-soft-foreground);
  animation: ai-caret-blink 1s steps(2, start) infinite;
}

@keyframes ai-caret-blink {
  to {
    visibility: hidden;
  }
}
</style>
