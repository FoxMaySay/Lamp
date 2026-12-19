/**
 * Main process entry: window creation, IPC registration and app lifecycle.
 *
 * The window keeps contextIsolation on, nodeIntegration off and sandbox on, because the preload only
 * needs contextBridge and ipcRenderer. The SQLite store is checkpointed and closed before the app
 * quits, so every committed edit is on disk when the window closes.
 */

import { join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, shell } from 'electron'
import icon from '../../resources/icon.png?asset'
import { LocalStore } from './data/store'
import { registerIpcHandlers } from './ipc'
import { AiRunner } from './services/ai-runner'
import { purgeExpiredTrash } from './services/script'

const store = new LocalStore()

let mainWindow: BrowserWindow | null = null
let flushing = false
const aiRunner = new AiRunner(store, () => mainWindow)

function isInternalUrl(target: string): boolean {
  if (target.startsWith('file://')) {
    return true
  }
  const devUrl = process.env.ELECTRON_RENDERER_URL
  return is.dev && Boolean(devUrl) && target.startsWith(devUrl as string)
}

async function handleExternalNavigation(url: string): Promise<void> {
  if (!/^(?:https?:\/\/|mailto:)/iu.test(url)) {
    return
  }
  try {
    await shell.openExternal(url)
  }
  catch (cause) {
    console.error('[main] 打开外部链接失败：', cause)
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 880,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#fafafa',
    title: 'Lamp',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void handleExternalNavigation(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isInternalUrl(url)) {
      return
    }
    event.preventDefault()
    void handleExternalNavigation(url)
  })

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  }
  else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.setName('Lamp')

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.lamp.app')
  if (process.platform === 'darwin') {
    app.dock?.setIcon(icon)
  }

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  await aiRunner.init()
  try {
    await purgeExpiredTrash(store)
  }
  catch (cause) {
    console.error('[main] 清理过期回收站失败：', cause)
  }
  registerIpcHandlers(store, aiRunner, () => mainWindow)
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

app.on('before-quit', (event) => {
  if (flushing) {
    return
  }
  flushing = true
  event.preventDefault()
  void aiRunner.shutdown()
    .then(() => store.flush())
    .catch((cause) => {
      console.error('[main] 退出前写入本地数据失败：', cause)
    })
    .finally(() => app.quit())
})
