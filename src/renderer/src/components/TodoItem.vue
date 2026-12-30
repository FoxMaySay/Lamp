<script setup lang="ts">
/**
 * One task row: completion circle, inline rename, and hover/focus-revealed actions.
 */

import type { Todo } from '@shared/types'
import { Check, Pencil, Trash2 } from 'lucide-vue-next'
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  todo: Todo
  busy: boolean
  error: boolean
  renameTodo: (id: number, title: string) => Promise<boolean>
}>()

const emit = defineEmits<{
  toggle: [id: number, completed: boolean]
  remove: [todo: Todo]
}>()

const { t } = useI18n()
const row = ref<HTMLElement | null>(null)
const titleInput = ref<HTMLInputElement | null>(null)
const renameButton = ref<HTMLButtonElement | null>(null)
const editing = ref(false)
const saving = ref(false)
const draft = ref('')

function startEditing(): void {
  if (props.busy || editing.value) {
    return
  }

  draft.value = props.todo.title
  editing.value = true
  void nextTick(() => {
    titleInput.value?.focus()
    titleInput.value?.select()
  })
}

async function saveTitle(): Promise<void> {
  if (saving.value) {
    return
  }

  const title = draft.value.trim()
  if (!title) {
    cancelEditing()
    return
  }

  if (title === props.todo.title) {
    finishEditing()
    return
  }

  saving.value = true
  const saved = await props.renameTodo(props.todo.id, title)
  saving.value = false

  if (!saved) {
    await nextTick()
    titleInput.value?.focus()
    return
  }

  finishEditing()
}

function cancelEditing(): void {
  if (saving.value) {
    return
  }

  editing.value = false
  draft.value = props.todo.title
  void nextTick(() => renameButton.value?.focus())
}

function finishEditing(): void {
  editing.value = false
  void nextTick(() => row.value?.focus())
}

function onEnter(event: KeyboardEvent): void {
  if (event.isComposing) {
    return
  }
  event.preventDefault()
  void saveTitle()
}

function onEscape(event: KeyboardEvent): void {
  if (event.isComposing) {
    return
  }
  event.preventDefault()
  cancelEditing()
}

function onBlur(): void {
  if (!saving.value) {
    void saveTitle()
  }
}

function onF2(event: KeyboardEvent): void {
  if (event.isComposing || editing.value) {
    return
  }
  event.preventDefault()
  startEditing()
}
</script>

<template>
  <li
    ref="row"
    tabindex="-1"
    class="group/row rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    @keydown.f2="onF2"
  >
    <div class="flex h-9 items-center rounded-sm px-2 transition-colors duration-100 hover:bg-state-hover">
      <button
        type="button"
        role="checkbox"
        class="grid size-6 shrink-0 place-items-center rounded-sm disabled:cursor-default"
        :aria-checked="todo.completed"
        :aria-label="todo.completed ? t('todo.markActive', { title: todo.title }) : t('todo.markComplete', { title: todo.title })"
        :aria-busy="busy"
        :disabled="busy"
        @click="emit('toggle', todo.id, !todo.completed)"
      >
        <span
          class="grid size-4 place-items-center rounded-full border-[1.5px] transition-colors duration-100"
          :class="todo.completed
            ? 'border-fg-muted bg-fg-muted text-canvas'
            : 'border-line-control group-hover/row:border-fg-muted'"
        >
          <Check
            v-if="todo.completed"
            :size="10"
            :stroke-width="2"
            aria-hidden="true"
          />
        </span>
      </button>

      <input
        v-if="editing"
        ref="titleInput"
        v-model="draft"
        type="text"
        class="ml-2 h-7 min-w-0 flex-1 rounded-sm border border-focus bg-control px-2 text-ui text-fg"
        :aria-label="t('todo.editLabel')"
        @keydown.enter="onEnter"
        @keydown.esc="onEscape"
        @blur="onBlur"
      >
      <span
        v-else
        class="ml-2 min-w-0 flex-1 truncate text-ui"
        :class="todo.completed ? 'text-fg-muted' : 'text-fg'"
      >
        {{ todo.title }}
      </span>

      <div class="ml-2 flex shrink-0 items-center opacity-0 transition-opacity duration-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100">
        <button
          ref="renameButton"
          type="button"
          class="grid size-7 place-items-center rounded-sm text-fg-muted transition-colors duration-100 hover:bg-state-hover hover:text-fg active:bg-state-pressed disabled:text-fg-disabled disabled:hover:bg-transparent"
          :aria-label="t('todo.rename', { title: todo.title })"
          :disabled="busy"
          @click="startEditing"
        >
          <Pencil :size="16" :stroke-width="1.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="grid size-7 place-items-center rounded-sm text-fg-muted transition-colors duration-100 hover:bg-state-hover hover:text-danger active:bg-state-pressed disabled:text-fg-disabled disabled:hover:bg-transparent disabled:hover:text-fg-disabled"
          :aria-label="t('todo.delete', { title: todo.title })"
          :disabled="busy"
          @click="emit('remove', todo)"
        >
          <Trash2 :size="16" :stroke-width="1.5" aria-hidden="true" />
        </button>
      </div>
    </div>
    <p v-if="error" class="px-2 pb-1 text-caption text-danger" role="alert">
      {{ t('errors.rename') }}
    </p>
  </li>
</template>
