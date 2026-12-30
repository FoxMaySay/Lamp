/**
 * Shared project state for the sidebar and tasks page.
 *
 * A single global instance keeps project creation, renaming, ordering and deletion synchronized
 * across both surfaces. The deletion revision lets the tasks page reload after a project archives
 * its tasks into the deleted-task bin.
 */

import type { ProjectCreateInput, ProjectDto } from '@shared/types'
import { call } from '@renderer/lib/api'
import { sortProjects } from '@shared/utils/project'
import { createGlobalState } from '@vueuse/core'
import { ref } from 'vue'

export const useProjects = createGlobalState(() => {
  const projects = ref<ProjectDto[]>([])
  const loading = ref(false)
  const error = ref<{ cause: unknown } | null>(null)
  const revision = ref(0)
  let loadingPromise: Promise<void> | null = null

  async function load(): Promise<void> {
    if (loadingPromise) {
      return loadingPromise
    }
    loadingPromise = (async () => {
      loading.value = true
      error.value = null
      try {
        projects.value = sortProjects(await call(window.api.projects.list()))
      }
      catch (cause) {
        error.value = { cause }
      }
      finally {
        loading.value = false
        loadingPromise = null
      }
    })()
    return loadingPromise
  }

  async function create(input: ProjectCreateInput): Promise<ProjectDto> {
    const created = await call(window.api.projects.create(input))
    projects.value = sortProjects([
      ...projects.value,
      created,
    ])
    return created
  }

  async function rename(projectId: string, name: string): Promise<ProjectDto> {
    const updated = await call(window.api.projects.rename(projectId, name))
    projects.value = projects.value.map(project => project.id === projectId
      ? updated
      : project)
    return updated
  }

  async function pin(projectId: string): Promise<void> {
    projects.value = await call(window.api.projects.pin(projectId))
  }

  async function remove(projectId: string): Promise<void> {
    const result = await call(window.api.projects.remove(projectId))
    projects.value = result.projects
    revision.value += 1
  }

  return {
    projects,
    loading,
    error,
    revision,
    load,
    create,
    rename,
    pin,
    remove,
  }
})
