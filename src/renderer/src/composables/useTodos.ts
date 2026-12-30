/**
 * Todo state and IPC-backed actions for the single-page renderer.
 *
 * Mutations wait for the main process before touching local state, so a failed write keeps both
 * the previous data and the user's pending input.
 */

import type { Todo, TodoFilter } from '@shared/types'
import { computed, ref } from 'vue'

export function useTodos() {
  const todos = ref<Todo[]>([])
  const filter = ref<TodoFilter>('all')
  const loading = ref(true)
  const loadFailed = ref(false)
  const adding = ref(false)
  const addFailed = ref(false)
  const toggleFailed = ref(false)
  const deleteFailed = ref(false)
  const rowFailures = ref<Record<number, boolean>>({})
  const busyIds = ref<number[]>([])

  const counts = computed<Record<TodoFilter, number>>(() => {
    const active = todos.value.filter(todo => !todo.completed).length
    return {
      all: todos.value.length,
      active,
      completed: todos.value.length - active,
    }
  })

  const visibleTodos = computed(() => {
    if (filter.value === 'active') {
      return todos.value.filter(todo => !todo.completed)
    }
    if (filter.value === 'completed') {
      return todos.value.filter(todo => todo.completed)
    }
    return todos.value
  })

  async function loadTodos(): Promise<void> {
    loading.value = true
    loadFailed.value = false
    const result = await window.api.todos.list('all')
    loading.value = false

    if (result.ok) {
      todos.value = result.data
    }
    else {
      loadFailed.value = true
    }
  }

  async function addTodo(title: string): Promise<boolean> {
    if (adding.value) {
      return false
    }

    addFailed.value = false
    adding.value = true
    const result = await window.api.todos.create(title)
    adding.value = false

    if (!result.ok) {
      addFailed.value = true
      return false
    }

    todos.value = [...todos.value, result.data]
    return true
  }

  async function renameTodo(id: number, title: string): Promise<boolean> {
    clearRowFailure(id)
    const result = await window.api.todos.rename(id, title)

    if (!result.ok) {
      rowFailures.value = { ...rowFailures.value, [id]: true }
      return false
    }

    replaceTodo(result.data)
    return true
  }

  async function toggleTodo(id: number, completed: boolean): Promise<boolean> {
    if (busyIds.value.includes(id)) {
      return false
    }

    toggleFailed.value = false
    setBusy(id, true)
    const result = await window.api.todos.setCompleted(id, completed)
    setBusy(id, false)

    if (!result.ok) {
      toggleFailed.value = true
      return false
    }

    replaceTodo(result.data)
    return true
  }

  async function removeTodo(id: number): Promise<boolean> {
    if (busyIds.value.includes(id)) {
      return false
    }

    deleteFailed.value = false
    setBusy(id, true)
    const result = await window.api.todos.remove(id)
    setBusy(id, false)

    if (!result.ok) {
      deleteFailed.value = true
      return false
    }

    todos.value = todos.value.filter(todo => todo.id !== id)
    clearRowFailure(id)
    return true
  }

  function setFilter(nextFilter: TodoFilter): void {
    filter.value = nextFilter
  }

  function clearAddFailure(): void {
    addFailed.value = false
  }

  function clearRowFailure(id: number): void {
    const next = { ...rowFailures.value }
    delete next[id]
    rowFailures.value = next
  }

  function resetDeleteFailure(): void {
    deleteFailed.value = false
  }

  function isBusy(id: number): boolean {
    return busyIds.value.includes(id)
  }

  function replaceTodo(todo: Todo): void {
    todos.value = todos.value.map(item => item.id === todo.id
      ? todo
      : item)
  }

  function setBusy(id: number, busy: boolean): void {
    busyIds.value = busy
      ? [...busyIds.value, id]
      : busyIds.value.filter(item => item !== id)
  }

  return {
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
  }
}
