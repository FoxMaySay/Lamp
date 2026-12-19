<script setup lang="ts">
/**
 * Composer of the AI panel: typed text with inline skill and reference chips, the `/` skill menu,
 * the `@` reference menu, queued messages, and send / stop.
 *
 * A textarea cannot hold inline atoms, so this box is contenteditable — but it is treated as a native
 * editor and never re-rendered from state: a pick inserts a `contenteditable=false` span showing only
 * `/handle` or `@label`, while the skill instruction stays on the skill record and references travel
 * as `{kind, id}` for the main process to resolve from the database. Pressing Enter while a reply
 * streams queues the draft instead of interrupting the running turn.
 */

import type { AiSkill } from '@renderer/composables/useScriptAiSkills'
import type { ScriptAiQueuedMessage } from '@renderer/types/script-ai'
import type { AiChatSkillRef, ScriptAiRef, ScriptAiReferenceCandidate, ScriptAiRefKind } from '@shared/types'
import { useScriptAiSkills } from '@renderer/composables/useScriptAiSkills'
import { createScriptAiClient } from '@renderer/utils/script-ai-api'
import { isScriptAiRefKind } from '@shared/types'
import {
  ArrowUp,
  AtSign,
  Camera,
  Clapperboard,
  FileText,
  Package,
  Square,
  UserRound,
  WandSparkles,
  X,
} from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{
  scriptId: string
  streaming?: boolean
  queued?: ScriptAiQueuedMessage[]
  seamless?: boolean
}>(), {
  streaming: false,
  queued: () => [],
  seamless: false,
})

const emit = defineEmits<{
  send: [payload: { text: string, skills: AiChatSkillRef[], refs: ScriptAiRef[] }]
  stop: []
  removeQueued: [id: string]
  sendQueued: []
}>()

const { skills, userSkills } = useScriptAiSkills()
const { t } = useI18n()
const client = createScriptAiClient()

const field = ref<HTMLDivElement | null>(null)
const empty = ref(true)
const composing = ref(false)

const slashOpen = ref(false)
const slashQuery = ref('')
const slashIndex = ref(0)
const menuList = ref<HTMLUListElement | null>(null)

const refCandidates = ref<ScriptAiReferenceCandidate[]>([])
const refLoadedFor = ref('')
const refOpen = ref(false)
const refQuery = ref('')
const refIndex = ref(0)
const refMenuList = ref<HTMLUListElement | null>(null)

const CARET_PAD = '\u200B'

const SLASH_PATTERN = /(?:^|\s)\/(\S*)$/u
const AT_PATTERN = /(?:^|[\s\u3400-\u9fff])@(\S*)$/u

const skillById = computed<Map<string, AiSkill>>(() => new Map(skills.value.map(skill => [skill.id, skill] as const)))

const primaryAction = computed(() => props.streaming
  ? {
      label: t('script.editor.ai.stop'),
      stop: true,
      disabled: false,
      run: () => emit('stop'),
    }
  : {
      label: t('script.editor.ai.send'),
      stop: false,
      disabled: empty.value,
      run: submit,
    })

const hintText = computed(() => props.streaming
  ? t('script.editor.ai.composerHintStreaming')
  : t('script.editor.ai.composerHint'))

const slashMatches = computed<AiSkill[]>(() => {
  const query = slashQuery.value.trim().toLowerCase()
  if (!query)
    return userSkills.value
  return userSkills.value.filter(skill =>
    skill.handle.toLowerCase().includes(query)
    || skill.label.toLowerCase().includes(query)
    || skill.description.toLowerCase().includes(query),
  )
})

const refMatches = computed<ScriptAiReferenceCandidate[]>(() => {
  const query = refQuery.value.trim().toLowerCase()
  if (!query)
    return refCandidates.value.slice(0, 12)
  return refCandidates.value.filter((item) => {
    const kindLabel = t(`script.editor.ai.refKinds.${item.kind}`).toLowerCase()
    return item.label.toLowerCase().includes(query)
      || (item.hint ?? '').toLowerCase().includes(query)
      || kindLabel.includes(query)
  }).slice(0, 12)
})

function kindLabel(kind: ScriptAiRefKind): string {
  return t(`script.editor.ai.refKinds.${kind}`)
}

function kindIcon(kind: ScriptAiRefKind) {
  switch (kind) {
    case 'scene':
      return Clapperboard
    case 'character':
      return UserRound
    case 'prop':
      return Package
    case 'storyboard':
      return Camera
    default:
      return FileText
  }
}

async function ensureReferences(force = false): Promise<void> {
  if (!force && refLoadedFor.value === props.scriptId)
    return
  refLoadedFor.value = props.scriptId
  try {
    refCandidates.value = await client.context.references(props.scriptId)
  }
  catch {
    refCandidates.value = []
    refLoadedFor.value = ''
  }
}

onMounted(() => {
  void ensureReferences()
})

watch(() => props.scriptId, () => {
  refLoadedFor.value = ''
  refCandidates.value = []
  void ensureReferences()
})

watch(refCandidates, () => {
  if (AT_PATTERN.test(textBeforeCaret()))
    syncRefMenu()
})

function readText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE)
    return (node.textContent ?? '').replace(/\u200B/gu, '')
  if (node.nodeName === 'BR')
    return '\n'
  if (!(node instanceof HTMLElement) || node.dataset.skillId || node.dataset.refKey)
    return ''
  const inner = Array.from(node.childNodes, readText).join('')
  return node.tagName === 'DIV' || node.tagName === 'P'
    ? `\n${inner}`
    : inner
}

type DraftToken
  = | { kind: 'text', text: string }
    | { kind: 'skill', skill: AiSkill }
    | { kind: 'ref', ref: ScriptAiRef }

function readDraft(): { text: string, skills: AiChatSkillRef[], refs: ScriptAiRef[] } {
  const root = field.value
  if (!root)
    return { text: '', skills: [], refs: [] }

  const tokens: DraftToken[] = []
  let buffer = ''
  const flush = (): void => {
    if (buffer !== '') {
      tokens.push({ kind: 'text', text: buffer })
      buffer = ''
    }
  }
  root.childNodes.forEach((node) => {
    if (node instanceof HTMLElement && node.dataset.skillId) {
      const skill = skillById.value.get(node.dataset.skillId)
      if (skill) {
        flush()
        tokens.push({ kind: 'skill', skill })
      }
      return
    }
    if (node instanceof HTMLElement && node.dataset.refKind && node.dataset.refId) {
      flush()
      if (isScriptAiRefKind(node.dataset.refKind)) {
        tokens.push({
          kind: 'ref',
          ref: {
            kind: node.dataset.refKind,
            id: node.dataset.refId,
          },
        })
      }
      return
    }
    buffer += readText(node)
  })
  flush()

  const picked: AiChatSkillRef[] = []
  const refs: ScriptAiRef[] = []
  const seenRefs = new Set<string>()
  let text = ''
  let seenSkill = false
  let currentSkill: AiSkill | null = null
  let argsBuffer = ''
  const commitSkill = (): void => {
    if (!currentSkill)
      return
    const args = argsBuffer.trim()
    picked.push({
      id: currentSkill.id,
      ...(args !== ''
        ? { args }
        : {}),
    })
    currentSkill = null
    argsBuffer = ''
  }
  for (const token of tokens) {
    if (token.kind === 'skill') {
      commitSkill()
      currentSkill = token.skill
      seenSkill = true
      continue
    }
    if (token.kind === 'ref') {
      const key = `${token.ref.kind}:${token.ref.id}`
      if (!seenRefs.has(key)) {
        seenRefs.add(key)
        refs.push(token.ref)
      }
      continue
    }
    if (seenSkill)
      argsBuffer += token.text
    else
      text += token.text
  }
  commitSkill()

  return {
    text: text.trim(),
    skills: picked,
    refs,
  }
}

function syncEmpty(): void {
  const draft = readDraft()
  empty.value = draft.text === '' && draft.skills.length === 0 && draft.refs.length === 0
}

function textBeforeCaret(): string {
  const root = field.value
  const selection = window.getSelection()
  if (!root || !selection || selection.rangeCount === 0)
    return ''

  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer))
    return ''

  const head = document.createRange()
  head.selectNodeContents(root)
  head.setEnd(range.endContainer, range.endOffset)
  const fragment = head.cloneContents()
  fragment.querySelectorAll<HTMLElement>('[data-skill-id], [data-ref-key]').forEach(chip => chip.replaceWith(document.createTextNode(' ')))
  return fragment.textContent ?? ''
}

function placeCaret(node: Node, offset: number): void {
  const selection = window.getSelection()
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  selection?.removeAllRanges()
  selection?.addRange(range)
  field.value?.focus()
}

function closeSlashMenu(): void {
  slashOpen.value = false
  slashQuery.value = ''
  slashIndex.value = 0
}

let refMenuOpen = false

function closeRefMenu(): void {
  refOpen.value = false
  refQuery.value = ''
  refIndex.value = 0
  refMenuOpen = false
}

function syncSlashMenu(): void {
  const match = textBeforeCaret().match(SLASH_PATTERN)
  if (!match) {
    closeSlashMenu()
    return
  }

  slashQuery.value = match[1] ?? ''
  slashIndex.value = 0
  slashOpen.value = slashMatches.value.length > 0
  if (slashOpen.value)
    closeRefMenu()
}

function syncRefMenu(): void {
  const match = textBeforeCaret().match(AT_PATTERN)
  if (!match) {
    refMenuOpen = false
    closeRefMenu()
    return
  }

  if (!refMenuOpen) {
    refMenuOpen = true
    void ensureReferences(true)
  }
  else {
    void ensureReferences()
  }
  refQuery.value = match[1] ?? ''
  refIndex.value = 0
  refOpen.value = refMatches.value.length > 0
  if (refOpen.value)
    closeSlashMenu()
}

function createChip(skill: AiSkill): HTMLSpanElement {
  const chip = document.createElement('span')
  chip.className = 'ai-skill-chip'
  chip.contentEditable = 'false'
  chip.dataset.skillId = skill.id
  chip.textContent = `/${skill.handle}`
  chip.title = [
    skill.label,
    skill.argumentsHint,
    skill.prompt.slice(0, 240),
  ].filter(Boolean).join('\n')
  return chip
}

function createRefChip(candidate: ScriptAiReferenceCandidate): HTMLSpanElement {
  const chip = document.createElement('span')
  chip.className = 'ai-ref-chip'
  chip.contentEditable = 'false'
  chip.dataset.refKey = `${candidate.kind}:${candidate.id}`
  chip.dataset.refKind = candidate.kind
  chip.dataset.refId = candidate.id
  chip.dataset.refLabel = candidate.label
  chip.textContent = `@${candidate.label}`
  chip.title = [
    kindLabel(candidate.kind),
    candidate.hint,
  ].filter(Boolean).join(' · ')
  return chip
}

function appendNode(node: HTMLElement): void {
  const root = field.value
  if (!root)
    return
  const pad = document.createTextNode(CARET_PAD)
  root.append(node, pad)
  syncEmpty()
  placeCaret(pad, 1)
}

function insertInlineNode(node: HTMLElement, replace = 0): void {
  const root = field.value
  const selection = window.getSelection()
  if (!root || !selection || selection.rangeCount === 0) {
    appendNode(node)
    return
  }

  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer)) {
    appendNode(node)
    return
  }

  if (replace > 0) {
    if (range.startContainer.nodeType !== Node.TEXT_NODE || range.startOffset < replace) {
      closeSlashMenu()
      closeRefMenu()
      return
    }
    range.setStart(range.startContainer, range.startOffset - replace)
  }
  range.deleteContents()

  range.insertNode(node)
  const pad = document.createTextNode(CARET_PAD)
  node.after(pad)

  closeSlashMenu()
  closeRefMenu()
  placeCaret(pad, 1)
  syncEmpty()
}

function insertChip(skill: AiSkill, replace = 0): void {
  insertInlineNode(createChip(skill), replace)
}

function chooseSlash(index: number): void {
  const skill = slashMatches.value[index]
  if (!skill)
    return
  const query = slashQuery.value
  insertChip(skill, query.length + 1)
}

function chooseRef(index: number): void {
  const candidate = refMatches.value[index]
  if (!candidate)
    return
  const query = refQuery.value
  insertInlineNode(createRefChip(candidate), query.length + 1)
}

function chipBeforeCaret(): HTMLElement | null {
  const root = field.value
  const selection = window.getSelection()
  if (!root || !selection || selection.rangeCount === 0)
    return null

  const range = selection.getRangeAt(0)
  if (!range.collapsed || !root.contains(range.startContainer))
    return null

  const { startContainer, startOffset } = range
  if (startContainer.nodeType === Node.TEXT_NODE) {
    const head = (startContainer.textContent ?? '').slice(0, startOffset)
    if (/[^\s\u200B]/u.test(head))
      return null
    const previous = startContainer.previousSibling
    return previous instanceof HTMLElement && (previous.dataset.skillId || previous.dataset.refKey)
      ? previous
      : null
  }

  const previous = startContainer.childNodes[startOffset - 1]
  return previous instanceof HTMLElement && (previous.dataset.skillId || previous.dataset.refKey)
    ? previous
    : null
}

function removeChip(chip: HTMLElement): void {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0)
    return

  const caret = selection.getRangeAt(0)
  const range = document.createRange()
  range.setStartBefore(chip)
  range.setEnd(caret.startContainer, caret.startOffset)
  range.deleteContents()
  closeSlashMenu()
  closeRefMenu()
  syncEmpty()

  const host = range.startContainer
  if (host.nodeType === Node.TEXT_NODE) {
    const text = host as Text
    if (text.data === '')
      text.data = CARET_PAD
    placeCaret(text, text.data.length)
    return
  }
  placeCaret(host, range.startOffset)
}

function insertLineBreak(): void {
  const selection = window.getSelection()
  const root = field.value
  if (!root || !selection || selection.rangeCount === 0)
    return

  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer))
    return

  range.deleteContents()
  const br = document.createElement('br')
  range.insertNode(br)
  const pad = document.createTextNode(CARET_PAD)
  br.after(pad)
  placeCaret(pad, 1)
  syncEmpty()
}

function submit(): void {
  const draft = readDraft()
  if (draft.text === '' && draft.skills.length === 0 && draft.refs.length === 0)
    return
  emit('send', draft)
}

function clear(): void {
  if (field.value)
    field.value.innerHTML = ''
  closeSlashMenu()
  closeRefMenu()
  syncEmpty()
  field.value?.focus()
}

function focusField(): void {
  field.value?.focus()
}

function onCompositionEnd(): void {
  composing.value = false
  syncEmpty()
  syncSlashMenu()
  syncRefMenu()
}

function onInput(): void {
  syncEmpty()
  if (composing.value)
    return
  syncSlashMenu()
  syncRefMenu()
}

function onBlur(): void {
  closeSlashMenu()
  closeRefMenu()
}

function onPaste(event: ClipboardEvent): void {
  const text = event.clipboardData?.getData('text/plain')
  if (text === undefined)
    return
  event.preventDefault()
  document.execCommand('insertText', false, text)
  onInput()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing)
    return

  if (refOpen.value) {
    const total = refMatches.value.length
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (total > 0)
        refIndex.value = (refIndex.value + 1) % total
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (total > 0)
        refIndex.value = (refIndex.value - 1 + total) % total
      return
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && total > 0) {
      event.preventDefault()
      chooseRef(refIndex.value)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeRefMenu()
      return
    }
  }

  if (slashOpen.value) {
    const total = slashMatches.value.length
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (total > 0)
        slashIndex.value = (slashIndex.value + 1) % total
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (total > 0)
        slashIndex.value = (slashIndex.value - 1 + total) % total
      return
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && total > 0) {
      event.preventDefault()
      chooseSlash(slashIndex.value)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeSlashMenu()
      return
    }
  }

  if (event.key === 'Backspace' && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const chip = chipBeforeCaret()
    if (chip) {
      event.preventDefault()
      removeChip(chip)
      return
    }
  }

  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    submit()
    return
  }

  if (event.key !== 'Enter')
    return

  event.preventDefault()
  if (event.shiftKey) {
    insertLineBreak()
    return
  }
  submit()
}

watch(slashIndex, async (index) => {
  await nextTick()
  const item = menuList.value?.children[index]
  if (item instanceof HTMLElement)
    item.scrollIntoView({ block: 'nearest' })
})

watch(refIndex, async (index) => {
  await nextTick()
  const item = refMenuList.value?.children[index]
  if (item instanceof HTMLElement)
    item.scrollIntoView({ block: 'nearest' })
})

defineExpose({
  insertSkill: (skill: AiSkill) => insertChip(skill),
  focus: () => field.value?.focus(),
  clear,
})
</script>

<template>
  <div
    class="shrink-0 px-4 pb-3"
    :class="props.seamless ? 'pt-1' : 'border-t border-line pt-3'"
  >
    <div
      v-if="props.queued.length > 0"
      class="mb-2 flex flex-col gap-1"
      :aria-label="$t('script.editor.ai.queueTitle')"
    >
      <div class="flex items-center justify-between gap-2">
        <p class="text-[11.5px] font-medium text-muted">
          {{ $t('script.editor.ai.queueTitle', { count: props.queued.length }) }}
        </p>
        <button
          v-if="!props.streaming"
          type="button"
          class="cursor-pointer rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-accent-soft-foreground transition-colors hover:bg-accent-soft"
          @click="emit('sendQueued')"
        >
          {{ $t('script.editor.ai.queueSendNow') }}
        </button>
      </div>
      <div
        v-for="item in props.queued"
        :key="item.id"
        class="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-2 py-1.5"
      >
        <span class="min-w-0 flex-1 truncate text-[12px] text-ink-soft">{{ item.text || item.skills[0]?.label }}</span>
        <button
          type="button"
          class="grid size-5 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill hover:text-ink"
          :aria-label="$t('script.editor.ai.queueRemove')"
          @click="emit('removeQueued', item.id)"
        >
          <X class="size-3" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div
      class="ai-composer relative rounded-xl border border-line-strong bg-surface transition-colors focus-within:border-accent"
      @click="focusField"
    >
      <Transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="translate-y-1 opacity-0"
        leave-active-class="transition duration-100 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div
          v-if="slashOpen"
          class="absolute inset-x-0 bottom-full z-20 mb-1.5 rounded-xl border border-line bg-surface p-1.5 shadow-overlay"
        >
          <p class="px-2 pt-0.5 pb-1 text-[11px] font-semibold tracking-wide text-muted">
            {{ $t('script.editor.ai.slashMenuTitle') }}
          </p>
          <ul ref="menuList" class="max-h-64 overflow-y-auto" role="listbox" :aria-label="$t('script.editor.ai.slashMenuTitle')">
            <li v-for="(skill, index) in slashMatches" :key="skill.id">
              <button
                type="button"
                role="option"
                :aria-selected="index === slashIndex"
                class="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors"
                :class="index === slashIndex ? 'bg-accent-soft' : 'hover:bg-surface-2'"
                @mouseenter="slashIndex = index"
                @mousedown.prevent
                @click="chooseSlash(index)"
              >
                <WandSparkles
                  class="mt-[0.1875rem] size-3.5 shrink-0"
                  :class="index === slashIndex ? 'text-accent-soft-foreground' : 'text-muted'"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1">
                  <span class="flex items-baseline gap-2">
                    <span
                      class="min-w-0 flex-1 truncate text-[13.5px] font-medium"
                      :class="index === slashIndex ? 'text-ink' : 'text-ink-soft'"
                    >{{ skill.label }}</span>
                    <span
                      class="shrink-0 text-[12px]"
                      :class="index === slashIndex ? 'text-accent-soft-foreground' : 'text-muted'"
                    >/{{ skill.handle }}</span>
                  </span>
                  <span
                    class="mt-0.5 block truncate text-[12px] leading-relaxed"
                    :class="index === slashIndex ? 'text-ink-soft' : 'text-muted'"
                  >{{ skill.argumentsHint || skill.description || skill.prompt }}</span>
                </span>
              </button>
            </li>
          </ul>
          <p class="px-2 pt-1 pb-0.5 text-[11.5px] text-muted">
            {{ $t('script.editor.ai.slashMenuHint') }}
          </p>
        </div>
      </Transition>

      <Transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="translate-y-1 opacity-0"
        leave-active-class="transition duration-100 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div
          v-if="refOpen"
          class="absolute inset-x-0 bottom-full z-20 mb-1.5 rounded-xl border border-line bg-surface p-1.5 shadow-overlay"
        >
          <p class="flex items-center gap-1.5 px-2 pt-0.5 pb-1 text-[11px] font-semibold tracking-wide text-muted">
            <AtSign class="size-3" :stroke-width="1.8" aria-hidden="true" />
            {{ $t('script.editor.ai.refMenuTitle') }}
          </p>
          <ul ref="refMenuList" class="max-h-64 overflow-y-auto" role="listbox" :aria-label="$t('script.editor.ai.refMenuTitle')">
            <li v-for="(candidate, index) in refMatches" :key="`${candidate.kind}:${candidate.id}`">
              <button
                type="button"
                role="option"
                :aria-selected="index === refIndex"
                class="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors"
                :class="index === refIndex ? 'bg-accent-soft' : 'hover:bg-surface-2'"
                @mouseenter="refIndex = index"
                @mousedown.prevent
                @click="chooseRef(index)"
              >
                <component
                  :is="kindIcon(candidate.kind)"
                  class="mt-[0.1875rem] size-3.5 shrink-0"
                  :class="index === refIndex ? 'text-accent-soft-foreground' : 'text-muted'"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1">
                  <span class="flex items-baseline gap-2">
                    <span
                      class="min-w-0 flex-1 truncate text-[13.5px] font-medium"
                      :class="index === refIndex ? 'text-ink' : 'text-ink-soft'"
                    >{{ candidate.label }}</span>
                    <span
                      class="shrink-0 text-[12px]"
                      :class="index === refIndex ? 'text-accent-soft-foreground' : 'text-muted'"
                    >{{ kindLabel(candidate.kind) }}</span>
                  </span>
                  <span
                    v-if="candidate.hint"
                    class="mt-0.5 block truncate text-[12px] leading-relaxed"
                    :class="index === refIndex ? 'text-ink-soft' : 'text-muted'"
                  >{{ candidate.hint }}</span>
                </span>
              </button>
            </li>
          </ul>
          <p class="px-2 pt-1 pb-0.5 text-[11.5px] text-muted">
            {{ $t('script.editor.ai.refMenuHint') }}
          </p>
        </div>
      </Transition>

      <div class="relative">
        <p
          v-if="empty && !composing"
          class="pointer-events-none absolute inset-x-3 top-2.5 text-[13.5px] leading-relaxed text-muted opacity-60"
          aria-hidden="true"
        >
          {{ $t('script.editor.ai.composerPlaceholder') }}
        </p>
        <div
          ref="field"
          class="ai-composer-field max-h-40 min-h-[4.25rem] w-full overflow-y-auto px-3 pt-2.5 pb-1.5 text-[13.5px] leading-relaxed text-ink outline-none"
          contenteditable="true"
          role="textbox"
          aria-multiline="true"
          :aria-label="$t('script.editor.ai.composerAriaLabel')"
          @input="onInput"
          @keydown="onKeydown"
          @paste="onPaste"
          @compositionstart="composing = true"
          @compositionend="onCompositionEnd"
          @blur="onBlur"
        />
      </div>

      <div class="flex items-center gap-2 px-2 pb-2">
        <span class="min-w-0 truncate text-[12px] text-muted opacity-60">{{ hintText }}</span>
        <button
          type="button"
          class="ml-auto inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink text-canvas transition-opacity enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-25"
          :disabled="primaryAction.disabled"
          :aria-label="primaryAction.label"
          :title="primaryAction.label"
          @click="primaryAction.run"
        >
          <Square v-if="primaryAction.stop" class="size-3.5 fill-current" :stroke-width="1.8" aria-hidden="true" />
          <ArrowUp v-else class="size-4" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ai-composer-field {
  white-space: pre-wrap;
  overflow-wrap: break-word;
}

.ai-composer-field:focus-visible {
  outline: none;
}

.ai-composer-field :deep(.ai-skill-chip) {
  display: inline-flex;
  align-items: center;
  max-width: 12rem;
  margin: 0 2px;
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent-soft-foreground);
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.45;
  vertical-align: middle;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
}

.ai-composer-field :deep(.ai-ref-chip) {
  display: inline-flex;
  align-items: center;
  max-width: 12rem;
  margin: 0 2px;
  padding: 1px 6px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--ink-soft);
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.4;
  vertical-align: middle;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
}
</style>
