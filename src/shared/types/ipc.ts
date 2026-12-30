/**
 * `window.api` contract: one method per IPC channel, grouped by domain.
 *
 * Every method resolves to ApiResult, so a rejected invoke never escapes the bridge and the
 * renderer branches on `error.name` instead of parsing exception messages.
 */

import type { ApiResult } from './api'
import type { AppInfo } from './app'
import type { NoteCreateInput, NoteDto, NoteUpdateInput } from './note'
import type { ProjectCreateInput, ProjectDeleteResultDto, ProjectDto } from './project'
import type {
  StorageOverviewDto,
  UpdateCheckResultDto,
  UpdateStateDto,
} from './settings'
import type { TaskCreateInput, TaskDto, TaskUpdateInput } from './task'

export interface NotesApi {
  list: () => Promise<ApiResult<NoteDto[]>>
  create: (input: NoteCreateInput) => Promise<ApiResult<NoteDto>>
  update: (noteId: string, input: NoteUpdateInput) => Promise<ApiResult<NoteDto>>
  remove: (noteId: string) => Promise<ApiResult<null>>
}

export interface TasksApi {
  list: () => Promise<ApiResult<TaskDto[]>>
  listDeleted: () => Promise<ApiResult<TaskDto[]>>
  create: (input: TaskCreateInput) => Promise<ApiResult<TaskDto>>
  update: (taskId: string, input: TaskUpdateInput) => Promise<ApiResult<TaskDto>>
  remove: (taskId: string) => Promise<ApiResult<null>>
  restore: (taskId: string) => Promise<ApiResult<TaskDto>>
  purge: (taskId: string) => Promise<ApiResult<null>>
}

export interface ProjectsApi {
  list: () => Promise<ApiResult<ProjectDto[]>>
  create: (input: ProjectCreateInput) => Promise<ApiResult<ProjectDto>>
  rename: (projectId: string, name: string) => Promise<ApiResult<ProjectDto>>
  pin: (projectId: string) => Promise<ApiResult<ProjectDto[]>>
  remove: (projectId: string) => Promise<ApiResult<ProjectDeleteResultDto>>
}

export interface StorageApi {
  overview: () => Promise<ApiResult<StorageOverviewDto>>
  compact: () => Promise<ApiResult<StorageOverviewDto>>
}

export interface UpdatesApi {
  state: () => Promise<ApiResult<UpdateStateDto>>
  setAutoCheck: (enabled: boolean) => Promise<ApiResult<UpdateStateDto>>
  check: () => Promise<ApiResult<UpdateCheckResultDto>>
}

export interface ElectronApi {
  info: () => Promise<ApiResult<AppInfo>>
  openUserData: () => Promise<ApiResult<null>>
  notes: NotesApi
  tasks: TasksApi
  projects: ProjectsApi
  storage: StorageApi
  updates: UpdatesApi
}
