/**
 * IPC handlers: one channel per renderer-facing operation.
 *
 * Handlers return ApiResult so a failure reaches the renderer as data, never as a rejected invoke.
 */

import type { ApiResult, AppInfo } from '../shared/types'
import { app, ipcMain } from 'electron'
import { IPC_CHANNELS } from '../shared/types'

export function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.appInfo, (): ApiResult<AppInfo> => ({
    ok: true,
    data: {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      versions: {
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
    },
  }))
}
