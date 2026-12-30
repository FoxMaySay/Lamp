/**
 * `window.api` contract: one method per IPC channel, plus the channel names it invokes.
 */

import type { ApiResult } from './api'
import type { ThemeMode } from './theme'
import type { Todo, TodoFilter } from './todo'

export const IPC_CHANNELS = {
  themeSet: 'app:set-theme',
  todoList: 'todo:list',
  todoCreate: 'todo:create',
  todoRename: 'todo:rename',
  todoSetCompleted: 'todo:set-completed',
  todoDelete: 'todo:delete',
} as const

export interface ElectronApi {
  setTheme: (theme: ThemeMode) => Promise<ApiResult<void>>
  todos: {
    list: (filter: TodoFilter) => Promise<ApiResult<Todo[]>>
    create: (title: string) => Promise<ApiResult<Todo>>
    rename: (id: number, title: string) => Promise<ApiResult<Todo>>
    setCompleted: (id: number, completed: boolean) => Promise<ApiResult<Todo>>
    remove: (id: number) => Promise<ApiResult<void>>
  }
}
