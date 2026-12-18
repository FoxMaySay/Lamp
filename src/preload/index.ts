/**
 * Preload bridge: exposes the narrow `window.api` surface through contextBridge.
 *
 * The renderer never receives ipcRenderer or require; each method mirrors one handler in
 * src/main/index.ts and is typed by ElectronApi in src/shared/types.ts.
 */

import type { IpcRendererEvent } from 'electron'
import type { AppInfo, ElectronApi, OpenTextFileResult } from '../shared/types'
import { contextBridge, ipcRenderer } from 'electron'

const api: ElectronApi = {
  info: () => ipcRenderer.invoke('app:info') as Promise<AppInfo>,

  openTextFile: () => ipcRenderer.invoke('dialog:open-text-file') as Promise<OpenTextFileResult>,

  openUserData: () => ipcRenderer.invoke('shell:open-user-data') as Promise<void>,

  onGreeting: (callback: (message: string) => void) => {
    const listener = (_event: IpcRendererEvent, message: string): void => callback(message)
    ipcRenderer.on('app:greeting', listener)
    return () => {
      ipcRenderer.removeListener('app:greeting', listener)
    }
  },
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
}
else {
  ;(window as unknown as { api: ElectronApi }).api = api
}
