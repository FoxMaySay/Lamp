/**
 * Personal task state: the active list plus the deleted-task bin, and the mutations both need.
 *
 * Mutations replace the matching entry with the persisted DTO and re-sort with the shared comparator,
 * so the grouped list never drifts from the store; failures bubble up to the caller's toast handler.
 * Deleting moves a task to the bin, so the page drops it locally while the settings pane reads it
 * back through `loadDeleted`.
 */

import type { TaskCreateInput, TaskDto, TaskUpdateInput } from '@shared/types'
import { call } from '@renderer/lib/api'
import { sortTasks } from '@shared/utils/task'
import { ref } from 'vue'

export function useTasks() {
  const tasks = ref<TaskDto[]>([])
  const loading = ref(false)
  const error = ref<{ cause: unknown } | null>(null)
  const deletedTasks = ref<TaskDto[]>([])
  const deletedLoading = ref(false)
  const deletedError = ref<{ cause: unknown } | null>(null)

  async function load(): Promise<void> {
    if (loading.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      tasks.value = sortTasks(await call(window.api.tasks.list()))
    }
    catch (cause) {
      error.value = { cause }
    }
    finally {
      loading.value = false
    }
  }

  async function create(input: TaskCreateInput): Promise<TaskDto> {
    const created = await call(window.api.tasks.create(input))
    tasks.value = sortTasks([
      created,
      ...tasks.value,
    ])
    return created
  }

  async function update(taskId: string, input: TaskUpdateInput): Promise<TaskDto> {
    const updated = await call(window.api.tasks.update(taskId, input))
    tasks.value = sortTasks(tasks.value.map(task => task.id === taskId
      ? updated
      : task))
    return updated
  }

  async function remove(taskId: string): Promise<void> {
    await call(window.api.tasks.remove(taskId))
    tasks.value = tasks.value.filter(task => task.id !== taskId)
  }

  async function loadDeleted(): Promise<void> {
    if (deletedLoading.value) {
      return
    }
    deletedLoading.value = true
    deletedError.value = null
    try {
      deletedTasks.value = await call(window.api.tasks.listDeleted())
    }
    catch (cause) {
      deletedError.value = { cause }
    }
    finally {
      deletedLoading.value = false
    }
  }

  async function restore(taskId: string): Promise<TaskDto> {
    const restored = await call(window.api.tasks.restore(taskId))
    deletedTasks.value = deletedTasks.value.filter(task => task.id !== taskId)
    return restored
  }

  async function purge(taskId: string): Promise<void> {
    await call(window.api.tasks.purge(taskId))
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
}
