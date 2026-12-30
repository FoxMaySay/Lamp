/**
 * IPC handlers: one channel per renderer-facing operation.
 *
 * Handlers return ApiResult so a failure reaches the renderer as data, never as a rejected invoke.
 * Every payload is checked again here because the renderer is an untrusted input boundary.
 */

import type { ApiErrorName, ApiResult, Todo } from '../shared/types'
import { BrowserWindow, ipcMain, nativeTheme } from 'electron'
import {
  IPC_CHANNELS,
  isThemeMode,
  isTodoFilter,
  normalizeTodoTitle,
} from '../shared/types'
import {
  createTodo,
  deleteTodo,
  listTodos,
  renameTodo,
  setTodoCompleted,
} from './database'

export function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.themeSet, (_event, payload: unknown): ApiResult<void> => {
    const input = readObject(payload)
    if (!isThemeMode(input?.theme)) {
      return failure('VALIDATION_ERROR')
    }

    nativeTheme.themeSource = input.theme
    for (const window of BrowserWindow.getAllWindows()) {
      window.setBackgroundColor(input.theme === 'light'
        ? '#f9f9fa'
        : '#09090a')
    }

    return { ok: true, data: undefined }
  })

  ipcMain.handle(IPC_CHANNELS.todoList, (_event, payload: unknown): ApiResult<Todo[]> => {
    const input = readObject(payload)
    const filter = input?.filter
    if (!isTodoFilter(filter)) {
      return failure('VALIDATION_ERROR')
    }

    return runDatabase(() => listTodos(filter))
  })

  ipcMain.handle(IPC_CHANNELS.todoCreate, (_event, payload: unknown): ApiResult<Todo> => {
    const input = readObject(payload)
    const title = normalizeTodoTitle(input?.title)
    if (!title) {
      return failure('VALIDATION_ERROR')
    }

    return runDatabase(() => createTodo(title))
  })

  ipcMain.handle(IPC_CHANNELS.todoRename, (_event, payload: unknown): ApiResult<Todo> => {
    const input = readObject(payload)
    const id = readId(input?.id)
    const title = normalizeTodoTitle(input?.title)
    if (id === null || !title) {
      return failure('VALIDATION_ERROR')
    }

    return runDatabase(() => requireTodo(renameTodo(id, title)))
  })

  ipcMain.handle(IPC_CHANNELS.todoSetCompleted, (_event, payload: unknown): ApiResult<Todo> => {
    const input = readObject(payload)
    const id = readId(input?.id)
    const completed = input?.completed
    if (id === null || typeof completed !== 'boolean') {
      return failure('VALIDATION_ERROR')
    }

    return runDatabase(() => requireTodo(setTodoCompleted(id, completed)))
  })

  ipcMain.handle(IPC_CHANNELS.todoDelete, (_event, payload: unknown): ApiResult<void> => {
    const input = readObject(payload)
    const id = readId(input?.id)
    if (id === null) {
      return failure('VALIDATION_ERROR')
    }

    return runDatabase(() => {
      if (!deleteTodo(id)) {
        throw new TodoNotFoundError()
      }
    })
  })
}

class TodoNotFoundError extends Error {
  constructor() {
    super('The todo does not exist.')
    this.name = 'TodoNotFoundError'
  }
}

function requireTodo(todo: Todo | null): Todo {
  if (!todo) {
    throw new TodoNotFoundError()
  }

  return todo
}

function runDatabase<T>(operation: () => T): ApiResult<T> {
  try {
    return {
      ok: true,
      data: operation(),
    }
  }
  catch (cause) {
    if (cause instanceof TodoNotFoundError) {
      return failure('NOT_FOUND')
    }

    console.error('[ipc] task database operation failed:', cause)
    return failure('DATABASE_ERROR')
  }
}

function readObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

function readId(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null
}

function failure(name: ApiErrorName): ApiResult<never> {
  return {
    ok: false,
    error: {
      name,
      message: name,
    },
  }
}
