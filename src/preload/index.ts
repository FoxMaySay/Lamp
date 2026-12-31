/**
 * Preload bridge: exposes the narrow `window.api` surface through contextBridge.
 *
 * The renderer never receives ipcRenderer or require. Each method mirrors one handler in
 * src/main/ipc.ts and is typed by ElectronApi; a rejected invoke is folded back into the ApiResult
 * failure shape with INTERNAL_ERROR so callers only ever branch on `ok`.
 */

import type {
  ApiResult,
  ElectronApi,
  NoteCreateInput,
  NoteDto,
  NoteUpdateInput,
  ProjectCreateInput,
  ProjectDeleteResultDto,
  ProjectDto,
  StorageOverviewDto,
  TaskCreateInput,
  TaskDto,
  TaskReminderSettingsDto,
  TaskUpdateInput,
  UpdateCheckResultDto,
  UpdateStateDto,
} from '@shared/types'
import { contextBridge, ipcRenderer } from 'electron'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<ApiResult<T>> {
  try {
    return await ipcRenderer.invoke(channel, ...args) as ApiResult<T>
  }
  catch (cause) {
    return {
      ok: false,
      error: {
        name: 'INTERNAL_ERROR',
        message: cause instanceof Error
          ? cause.message
          : String(cause),
      },
    }
  }
}

const api: ElectronApi = {
  openUserData: () => invoke<null>('shell:open-user-data'),

  notes: {
    list: () => invoke<NoteDto[]>('notes:list'),
    create: (input: NoteCreateInput) => invoke<NoteDto>('notes:create', input),
    update: (noteId: string, input: NoteUpdateInput) => invoke<NoteDto>('notes:update', noteId, input),
    remove: (noteId: string) => invoke<null>('notes:delete', noteId),
  },

  tasks: {
    list: () => invoke<TaskDto[]>('tasks:list'),
    listDeleted: () => invoke<TaskDto[]>('tasks:list-deleted'),
    create: (input: TaskCreateInput) => invoke<TaskDto>('tasks:create', input),
    update: (taskId: string, input: TaskUpdateInput) => invoke<TaskDto>('tasks:update', taskId, input),
    remove: (taskId: string) => invoke<null>('tasks:delete', taskId),
    restore: (taskId: string) => invoke<TaskDto>('tasks:restore', taskId),
    purge: (taskId: string) => invoke<null>('tasks:purge', taskId),
  },

  projects: {
    list: () => invoke<ProjectDto[]>('projects:list'),
    create: (input: ProjectCreateInput) => invoke<ProjectDto>('projects:create', input),
    rename: (projectId: string, name: string) => invoke<ProjectDto>('projects:rename', projectId, name),
    pin: (projectId: string) => invoke<ProjectDto[]>('projects:pin', projectId),
    remove: (projectId: string) => invoke<ProjectDeleteResultDto>('projects:delete', projectId),
  },

  storage: {
    overview: () => invoke<StorageOverviewDto>('storage:overview'),
    compact: () => invoke<StorageOverviewDto>('storage:compact'),
  },

  reminders: {
    settings: () => invoke<TaskReminderSettingsDto>('reminders:settings'),
    update: settings => invoke<TaskReminderSettingsDto>('reminders:update', settings),
  },

  updates: {
    state: () => invoke<UpdateStateDto>('updates:state'),
    setAutoCheck: (enabled: boolean) => invoke<UpdateStateDto>('updates:set-auto-check', enabled),
    check: () => invoke<UpdateCheckResultDto>('updates:check'),
  },
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
}
else {
  ;(window as unknown as { api: ElectronApi }).api = api
}
