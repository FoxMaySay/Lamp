/**
 * Preload bridge: exposes the narrow `window.api` surface through contextBridge.
 *
 * The renderer never receives ipcRenderer or require. A rejected invoke is folded back into the
 * ApiResult failure shape so callers only ever branch on `ok`.
 */

import type { ApiResult, ElectronApi } from '../shared/types'
import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS } from '../shared/types'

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
  setTheme: theme => invoke(IPC_CHANNELS.themeSet, { theme }),
  todos: {
    list: filter => invoke(IPC_CHANNELS.todoList, { filter }),
    create: title => invoke(IPC_CHANNELS.todoCreate, { title }),
    rename: (id, title) => invoke(IPC_CHANNELS.todoRename, { id, title }),
    setCompleted: (id, completed) => invoke(IPC_CHANNELS.todoSetCompleted, { id, completed }),
    remove: id => invoke(IPC_CHANNELS.todoDelete, { id }),
  },
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
}
else {
  ;(window as unknown as { api: ElectronApi }).api = api
}
