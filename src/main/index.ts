/**
 * Main process entry: window creation, IPC handlers and app lifecycle.
 *
 * Every channel registered here has one matching method on ElectronApi in
 * src/shared/types.ts, so a new capability always touches this file, the preload bridge and the
 * shared contract together.
 */

import type { IpcMainInvokeEvent, OpenDialogOptions, OpenDialogReturnValue } from 'electron'
import type { AppInfo, OpenTextFileResult } from '../shared/types'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
} from 'electron'

const MAX_PREVIEW_CHARS = 20_000

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 880,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f5f5f5',
    title: 'inksss',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow?.webContents.send(
      'app:greeting',
      `主进程已就绪 · ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`,
    )
  })

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  }
  else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:info', (): AppInfo => {
    return {
      appName: app.getName(),
      appVersion: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      v8: process.versions.v8,
      platform: `${process.platform} ${process.arch}`,
      userData: app.getPath('userData'),
    }
  })

  ipcMain.handle('dialog:open-text-file', async (_event: IpcMainInvokeEvent): Promise<OpenTextFileResult> => {
    const options: OpenDialogOptions = {
      title: '选择一个文本文件',
      properties: ['openFile'],
      filters: [
        {
          name: '文本 / 代码',
          extensions: [
            'txt',
            'md',
            'json',
            'ts',
            'js',
            'vue',
            'css',
            'html',
          ],
        },
        {
          name: '所有文件',
          extensions: ['*'],
        },
      ],
    }

    const result: OpenDialogReturnValue = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options)

    const filePath = result.filePaths[0]
    if (result.canceled || !filePath) {
      return { canceled: true }
    }

    try {
      const text = await readFile(filePath, 'utf8')
      const truncated = text.length > MAX_PREVIEW_CHARS
      return {
        canceled: false,
        filePath,
        content: truncated
          ? text.slice(0, MAX_PREVIEW_CHARS)
          : text,
        truncated,
      }
    }
    catch (error) {
      return {
        canceled: false,
        filePath,
        content: `读取失败：${error instanceof Error
          ? error.message
          : String(error)}`,
      }
    }
  })

  ipcMain.handle('shell:open-user-data', async (): Promise<void> => {
    const error = await shell.openPath(app.getPath('userData'))
    if (error) {
      throw new Error(error)
    }
  })
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.inksss.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpcHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0)
      createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
