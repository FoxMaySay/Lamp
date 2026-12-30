<script setup lang="ts">
/**
 * Task list view: fixed header, filters and add form above one scrolling list.
 */

import type { Todo, TodoFilter } from '@shared/types'
import { Settings } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import AppHeader from '../components/AppHeader.vue'
import DeleteTodoDialog from '../components/DeleteTodoDialog.vue'
import EmptyState from '../components/EmptyState.vue'
import TodoItem from '../components/TodoItem.vue'
import { useTodos } from '../composables/useTodos'

const { t } = useI18n()
const draft = ref('')
const emptyFailed = ref(false)
const addInput = ref<HTMLInputElement | null>(null)
const deleteTarget = ref<Todo | null>(null)
const deleting = ref(false)

const {
  todos,
  filter,
  loading,
  loadFailed,
  adding,
  addFailed,
  toggleFailed,
  deleteFailed,
  rowFailures,
  counts,
  visibleTodos,
  loadTodos,
  addTodo,
  renameTodo,
  toggleTodo,
  removeTodo,
  setFilter,
  clearAddFailure,
  clearRowFailure,
  resetDeleteFailure,
  isBusy,
} = useTodos()

const filterOptions = computed<Array<{ value: TodoFilter, label: string, count: number }>>(() => [
  {
    value: 'all',
    label: t('filters.all'),
    count: counts.value.all,
  },
  {
    value: 'active',
    label: t('filters.active'),
    count: counts.value.active,
  },
  {
    value: 'completed',
    label: t('filters.completed'),
    count: counts.value.completed,
  },
])

const emptyVariant = computed<'first' | 'active' | 'completed'>(() => {
  if (todos.value.length === 0) {
    return 'first'
  }
  return filter.value === 'active'
    ? 'active'
    : 'completed'
})

const addError = computed(() => {
  if (emptyFailed.value) {
    return t('add.empty')
  }
  return addFailed.value
    ? t('errors.add')
    : ''
})

const canAdd = computed(() => draft.value.trim().length > 0 && !adding.value)

onMounted(() => {
  void loadTodos()
})

async function submitTodo(): Promise<void> {
  emptyFailed.value = false

  if (!draft.value.trim()) {
    emptyFailed.value = true
    addInput.value?.focus()
    return
  }

  const added = await addTodo(draft.value)
  if (!added) {
    return
  }

  if (filter.value === 'completed') {
    setFilter('all')
  }

  draft.value = ''
  await nextTick()
  addInput.value?.focus()
}

function onAddEnter(event: KeyboardEvent): void {
  if (event.isComposing) {
    return
  }
  event.preventDefault()
  void submitTodo()
}

function onDraftInput(): void {
  emptyFailed.value = false
  clearAddFailure()
}

function focusAddInput(): void {
  addInput.value?.focus()
}

function onEmptyAction(): void {
  if (emptyVariant.value === 'first') {
    focusAddInput()
  }
  else {
    setFilter('all')
  }
}

function requestDelete(todo: Todo): void {
  resetDeleteFailure()
  deleteTarget.value = todo
}

function onDeleteOpenChange(open: boolean): void {
  if (open || deleting.value) {
    return
  }
  deleteTarget.value = null
  resetDeleteFailure()
}

async function confirmDelete(): Promise<void> {
  if (!deleteTarget.value || deleting.value) {
    return
  }

  deleting.value = true
  const removed = await removeTodo(deleteTarget.value.id)
  deleting.value = false

  if (!removed) {
    return
  }

  deleteTarget.value = null
  await nextTick()
  addInput.value?.focus()
}
</script>

<template>
  <div class="flex h-full flex-col bg-canvas text-fg">
    <AppHeader :title="t('app.name')">
      <template #actions>
        <span class="text-caption tabular-nums text-fg-muted">
          {{ t('header.pending', { count: counts.active }) }}
        </span>
        <RouterLink
          to="/settings"
          class="grid size-7 place-items-center rounded-sm text-fg-muted transition-colors duration-100 hover:bg-state-hover hover:text-fg active:bg-state-pressed"
          :aria-label="t('settings.open')"
        >
          <Settings :size="16" :stroke-width="1.5" aria-hidden="true" />
        </RouterLink>
      </template>
    </AppHeader>

    <nav
      class="flex h-11 shrink-0 items-center gap-5 border-b border-line-subtle px-6"
      :aria-label="t('filters.label')"
    >
      <button
        v-for="option in filterOptions"
        :key="option.value"
        type="button"
        class="relative flex h-full items-center gap-1.5 text-ui transition-colors duration-100 hover:text-fg"
        :class="filter === option.value ? 'font-medium text-fg' : 'text-fg-muted'"
        :aria-current="filter === option.value ? 'page' : undefined"
        @click="setFilter(option.value)"
      >
        <span>{{ option.label }}</span>
        <span class="text-caption tabular-nums text-fg-muted">{{ option.count }}</span>
        <span
          v-if="filter === option.value"
          class="absolute inset-x-0 -bottom-px h-0.5 bg-fg"
          aria-hidden="true"
        />
      </button>
    </nav>

    <div class="shrink-0">
      <div class="mx-auto w-full max-w-[640px] px-6 pt-4">
        <div class="flex items-center gap-2">
          <input
            ref="addInput"
            v-model="draft"
            type="text"
            class="h-8 min-w-0 flex-1 rounded-md border bg-control px-3 text-ui text-fg placeholder:text-fg-muted"
            :class="addError ? 'border-danger' : 'border-line-control'"
            :placeholder="t('add.placeholder')"
            :aria-label="t('add.label')"
            :aria-invalid="Boolean(addError)"
            :aria-describedby="addError ? 'add-error' : undefined"
            @input="onDraftInput"
            @keydown.enter="onAddEnter"
          >
          <button
            type="button"
            class="inline-flex h-8 shrink-0 items-center rounded-md bg-action px-3 text-ui font-medium text-action-fg transition-colors duration-100 hover:bg-action-hover active:bg-action disabled:bg-subtle disabled:text-fg-disabled"
            :disabled="!canAdd"
            :aria-busy="adding"
            @click="submitTodo"
          >
            {{ t('add.action') }}
          </button>
        </div>
        <p v-if="addError" id="add-error" class="mt-1 text-caption text-danger" role="alert">
          {{ addError }}
        </p>
      </div>
    </div>

    <main class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex min-h-full w-full max-w-[640px] flex-col px-6 pb-6">
        <p v-if="toggleFailed" class="mt-4 text-caption text-danger" role="alert">
          {{ t('errors.toggle') }}
        </p>

        <section class="mt-4 flex flex-1 flex-col">
          <p
            v-if="loading"
            class="py-16 text-center text-ui text-fg-muted"
            aria-live="polite"
          >
            {{ t('list.loading') }}
          </p>

          <div v-else-if="loadFailed" class="flex flex-1 flex-col items-center justify-center py-16 text-center">
            <p class="text-ui text-fg" role="alert">
              {{ t('errors.load') }}
            </p>
            <button
              type="button"
              class="mt-4 inline-flex h-8 items-center rounded-md border border-line px-3 text-ui text-fg transition-colors duration-100 hover:bg-state-hover active:bg-state-pressed"
              @click="loadTodos"
            >
              {{ t('errors.retry') }}
            </button>
          </div>

          <EmptyState
            v-else-if="visibleTodos.length === 0"
            :variant="emptyVariant"
            @action="onEmptyAction"
          />

          <ul v-else class="space-y-0.5" :aria-label="t('list.label')">
            <TodoItem
              v-for="todo in visibleTodos"
              :key="todo.id"
              :todo="todo"
              :busy="isBusy(todo.id)"
              :error="Boolean(rowFailures[todo.id])"
              :rename-todo="renameTodo"
              @toggle="toggleTodo"
              @remove="requestDelete"
              @focusin="clearRowFailure(todo.id)"
            />
          </ul>
        </section>
      </div>
    </main>

    <DeleteTodoDialog
      :open="deleteTarget !== null"
      :todo="deleteTarget"
      :busy="deleting"
      :error="deleteFailed"
      @update:open="onDeleteOpenChange"
      @confirm="confirmDelete"
    />
  </div>
</template>
