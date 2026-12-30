/**
 * Task projects: ordered names that contain tasks and keep at least one active project in storage.
 *
 * Deleting a project soft-deletes it and archives its active tasks instead of removing either side.
 * Keeping the project row lets restoring any archived task restore the same project container.
 */

import type { ProjectDeleteResultDto, ProjectDto } from '@shared/types'
import type { LocalStore, ProjectRecord, StoreFile } from '../data/store'
import { PROJECT_NAME_MAX_LENGTH } from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { sortProjects } from '@shared/utils/project'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'

const CONTROL_PATTERN = /[\p{Cc}\p{Cs}]/gu

function invalid(field: string): DomainError {
  return new DomainError('INVALID_PROJECT_INPUT', { resource: 'project', field })
}

function assertProjectName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw invalid('name')
  }
  const name = raw
    .replace(/\r\n?/gu, '\n')
    .replace(CONTROL_PATTERN, (char) => {
      return char === '\n' || char === '\t'
        ? ' '
        : ''
    })
    .replace(/\s+/gu, ' ')
    .trim()
  if (name === '' || [...name].length > PROJECT_NAME_MAX_LENGTH) {
    throw invalid('name')
  }
  return name
}

function activeProjects(state: StoreFile): ProjectRecord[] {
  return sortProjects(state.projects.filter(project => project.deletedAt === null))
}

function reindexProjects(projects: ProjectRecord[]): void {
  projects.forEach((project, position) => {
    project.position = position
  })
}

function toDto(record: ProjectRecord): ProjectDto {
  return {
    id: record.id,
    name: record.name,
    position: record.position,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function createDefaultRecord(now: string): ProjectRecord {
  return {
    id: uuid7(),
    name: '',
    position: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }
}

function findActiveProject(state: StoreFile, projectId: string): ProjectRecord | undefined {
  return state.projects.find(project => project.id === projectId && project.deletedAt === null)
}

export function ensureProjectInvariant(state: StoreFile): string {
  let ordered = activeProjects(state)
  if (ordered.length === 0) {
    const defaultProject = createDefaultRecord(nowIso())
    state.projects.push(defaultProject)
    ordered = [defaultProject]
  }
  reindexProjects(ordered)

  const projectIds = new Set(ordered.map(project => project.id))
  const defaultProjectId = ordered[0].id
  for (const task of state.tasks) {
    if (task.deletedAt === null && (task.projectId === null || !projectIds.has(task.projectId))) {
      task.projectId = defaultProjectId
    }
  }
  return defaultProjectId
}

export function restoreTaskProject(state: StoreFile, projectId: string | null): string {
  const project = projectId === null
    ? undefined
    : state.projects.find(item => item.id === projectId)
  if (!project) {
    return ensureProjectInvariant(state)
  }

  if (project.deletedAt !== null) {
    const active = activeProjects(state)
    project.position = active.length
    project.deletedAt = null
    project.updatedAt = nowIso()
  }
  reindexProjects(activeProjects(state))
  return project.id
}

function projectList(state: StoreFile): ProjectDto[] {
  return activeProjects(state).map(toDto)
}

export async function listProjects(store: LocalStore): Promise<ProjectDto[]> {
  return store.update((state) => {
    ensureProjectInvariant(state)
    return projectList(state)
  })
}

export async function createProject(
  store: LocalStore,
  input: { name?: unknown },
): Promise<ProjectDto> {
  const name = assertProjectName(input.name)
  return store.update((state) => {
    ensureProjectInvariant(state)
    const now = nowIso()
    const project: ProjectRecord = {
      id: uuid7(),
      name,
      position: activeProjects(state).length,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    state.projects.push(project)
    return toDto(project)
  })
}

export async function renameProject(
  store: LocalStore,
  projectId: string,
  rawName: unknown,
): Promise<ProjectDto> {
  const name = assertProjectName(rawName)
  return store.update((state) => {
    const project = findActiveProject(state, projectId)
    if (!project) {
      throw new DomainError('PROJECT_NOT_FOUND', { projectId })
    }
    project.name = name
    project.updatedAt = nowIso()
    return toDto(project)
  })
}

export async function pinProject(store: LocalStore, projectId: string): Promise<ProjectDto[]> {
  return store.update((state) => {
    const ordered = activeProjects(state)
    const index = ordered.findIndex(project => project.id === projectId)
    if (index === -1) {
      throw new DomainError('PROJECT_NOT_FOUND', { projectId })
    }
    if (index > 0) {
      const target = ordered.splice(index, 1)[0]
      target.updatedAt = nowIso()
      ordered.unshift(target)
      reindexProjects(ordered)
    }
    return ordered.map(toDto)
  })
}

export async function deleteProject(
  store: LocalStore,
  projectId: string,
): Promise<ProjectDeleteResultDto> {
  return store.update((state) => {
    ensureProjectInvariant(state)
    const active = activeProjects(state)
    const project = active.find(item => item.id === projectId)
    if (!project) {
      throw new DomainError('PROJECT_NOT_FOUND', { projectId })
    }

    const now = nowIso()
    project.deletedAt = now
    project.updatedAt = now
    for (const task of state.tasks) {
      if (task.projectId === projectId && task.deletedAt === null) {
        task.deletedAt = now
        task.updatedAt = now
      }
    }

    const remaining = active.filter(item => item.id !== projectId)
    if (remaining.length === 0) {
      const defaultProject = createDefaultRecord(now)
      state.projects.push(defaultProject)
      remaining.push(defaultProject)
    }
    reindexProjects(remaining)

    return {
      projects: remaining.map(toDto),
    }
  })
}
