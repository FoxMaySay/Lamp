/**
 * Shared personal task state: one global active list plus the deleted-task bin and their mutations.
 *
 * A single global instance keeps the tasks page, calendar and deleted-task bin synchronized. Every
 * mutation applies the persisted DTO and re-sorts with the shared comparator; failures bubble up to
 * the caller's toast handler. `load` / `loadDeleted` coalesce concurrent calls by chaining a fresh
 * read rather than dropping reloads, and sequence guards stop an older in-flight read from
 * overwriting a newer mutation result. Restoring a task returns it to both the bin and active list.
 * Completing or canceling a recurring task creates a successor row in the main process, so
 * `update` reloads the list to pick up the next open occurrence.
 */

import type { TaskCreateInput, TaskDto, TaskUpdateInput } from '@shared/types'
import { call } from '@renderer/lib/api'
import { isTaskStatusTerminal } from '@shared/types'
import { sortTasks } from '@shared/utils/task'
import { createGlobalState } from '@vueuse/core'
import { ref } from 'vue'

export const useTasks = createGlobalState(() => {
  const tasks = ref<TaskDto[]>([])
  const loading = ref(false)
  const error = ref<{ cause: unknown } | null>(null)
  const deletedTasks = ref<TaskDto[]>([])
  const deletedLoading = ref(false)
  const deletedError = ref<{ cause: unknown } | null>(null)

  let loadSeq = 0
  let deletedSeq = 0
  let loadingPromise: Promise<void> | null = null
  let deletedLoadingPromise: Promise<void> | null = null

  function load(): Promise<void> {
    if (loadingPromise) {
      return loadingPromise.then(() => load())
    }
    const seq = ++loadSeq
    loading.value = true
    error.value = null
    loadingPromise = (async () => {
      try {
        const list = await call(window.api.tasks.list())
        if (seq === loadSeq) {
          tasks.value = sortTasks(list)
        }
      }
      catch (cause) {
        if (seq === loadSeq) {
          error.value = { cause }
        }
      }
      finally {
        loading.value = false
        loadingPromise = null
      }
    })()
    return loadingPromise
  }

  async function create(input: TaskCreateInput): Promise<TaskDto> {
    const created = await call(window.api.tasks.create(input))
    loadSeq += 1
    tasks.value = sortTasks([
      created,
      ...tasks.value,
    ])
    return created
  }

  async function update(taskId: string, input: TaskUpdateInput): Promise<TaskDto> {
    const current = tasks.value.find(task => task.id === taskId)
    const recurrence = input.recurrence ?? current?.recurrence
    const advancesRecurrence = input.status !== undefined
      && input.status !== current?.status
      && isTaskStatusTerminal(input.status)
      && recurrence !== undefined
      && recurrence !== 'none'
    const updated = await call(window.api.tasks.update(taskId, input))
    loadSeq += 1
    tasks.value = sortTasks(tasks.value.map(task => task.id === taskId
      ? updated
      : task))
    if (advancesRecurrence) {
      await load()
    }
    return updated
  }

  async function remove(taskId: string): Promise<void> {
    await call(window.api.tasks.remove(taskId))
    loadSeq += 1
    tasks.value = tasks.value.filter(task => task.id !== taskId)
  }

  function loadDeleted(): Promise<void> {
    if (deletedLoadingPromise) {
      return deletedLoadingPromise.then(() => loadDeleted())
    }
    const seq = ++deletedSeq
    deletedLoading.value = true
    deletedError.value = null
    deletedLoadingPromise = (async () => {
      try {
        const list = await call(window.api.tasks.listDeleted())
        if (seq === deletedSeq) {
          deletedTasks.value = list
        }
      }
      catch (cause) {
        if (seq === deletedSeq) {
          deletedError.value = { cause }
        }
      }
      finally {
        deletedLoading.value = false
        deletedLoadingPromise = null
      }
    })()
    return deletedLoadingPromise
  }

  async function restore(taskId: string): Promise<TaskDto> {
    const restored = await call(window.api.tasks.restore(taskId))
    deletedSeq += 1
    deletedTasks.value = deletedTasks.value.filter(task => task.id !== taskId)
    loadSeq += 1
    tasks.value = sortTasks([
      restored,
      ...tasks.value.filter(task => task.id !== taskId),
    ])
    return restored
  }

  async function purge(taskId: string): Promise<void> {
    await call(window.api.tasks.purge(taskId))
    deletedSeq += 1
    deletedTasks.value = deletedTasks.value.filter(task => task.id !== taskId)
  }

  return {
    tasks,
    loading,
    error,
    load,
    create,
    update,
    remove,
    deletedTasks,
    deletedLoading,
    deletedError,
    loadDeleted,
    restore,
    purge,
  }
})
