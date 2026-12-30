/**
 * Main process entry: creates the Quill window and wires the app lifecycle.
 *
 * The window keeps contextIsolation on, nodeIntegration off and sandbox on; the preload bridge
 * only needs contextBridge and ipcRenderer. The SQLite database opens before the first window so
 * the renderer never sees a half-initialized store.
 */

import { join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, dialog, nativeTheme } from 'electron'
import { closeDatabase, openDatabase, UnsupportedDatabaseVersionError } from './database'
import { registerIpcHandlers } from './ipc'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 680,
    minWidth: 720,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#09090a',
    title: 'Quill',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  }
  else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.setName('Quill')

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.quill.app')
  nativeTheme.themeSource = 'dark'

  try {
    openDatabase(join(app.getPath('userData'), 'quill.db'))
  }
  catch (cause) {
    const message = cause instanceof UnsupportedDatabaseVersionError
      ? '任务数据库来自更新版本的 Quill，当前版本无法打开。原文件已保留，请升级 Quill 后重试。'
      : '任务数据库初始化失败。原文件已保留，请重启 Quill 或检查应用数据目录。'
    dialog.showErrorBox('无法打开 Quill', message)
    app.quit()
    return
  }

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpcHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
}).catch((cause) => {
  console.error('[main] 应用启动失败：', cause)
  app.quit()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  closeDatabase()
})
