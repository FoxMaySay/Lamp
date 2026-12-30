/**
 * Statistics state: loads active tasks, notes and projects together for the statistics page.
 *
 * Figures are derived in the renderer from the active lists only, so soft-deleted tasks and removed
 * notes never count toward the overview.
 */

import type { NoteDto, TaskDto } from '@shared/types'
import { call } from '@renderer/lib/api'
import { ref } from 'vue'

export function useStats() {
  const tasks = ref<TaskDto[]>([])
  const notes = ref<NoteDto[]>([])
  const projectCount = ref(0)
  const loading = ref(false)
  const error = ref<{ cause: unknown } | null>(null)

  async function load(): Promise<void> {
    if (loading.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      const [taskList, noteList, projects] = await Promise.all([
        call(window.api.tasks.list()),
        call(window.api.notes.list()),
        call(window.api.projects.list()),
      ])
      tasks.value = taskList
      notes.value = noteList
      projectCount.value = projects.length
    }
    catch (cause) {
      error.value = { cause }
    }
    finally {
      loading.value = false
    }
  }

  return {
    tasks,
    notes,
    projectCount,
    loading,
    error,
    load,
  }
}
