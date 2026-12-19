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
import {
  getRestoreBounds,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  parseWindowState,
  saveWindowState,
} from './services/window-state'

const store = new LocalStore()

let mainWindow: BrowserWindow | null = null
let flushing = false
let pendingWindowStateSave: Promise<void> = Promise.resolve()
let windowStateTimer: ReturnType<typeof setTimeout> | null = null
const WINDOW_STATE_SAVE_DELAY = 300
const aiRunner = new AiRunner(store, () => mainWindow)

function clearWindowStateTimer(): void {
  if (windowStateTimer) {
    clearTimeout(windowStateTimer)
    windowStateTimer = null
  }
}

function persistWindowState(win: BrowserWindow | null): Promise<void> {
  clearWindowStateTimer()
  if (!win || win.isDestroyed()) {
    return pendingWindowStateSave
  }
  pendingWindowStateSave = saveWindowState(store, win)
    .catch((cause) => {
      console.error('[main] 保存窗口状态失败：', cause)
    })
  return pendingWindowStateSave
}

function scheduleWindowStateSave(win: BrowserWindow): void {
  clearWindowStateTimer()
  windowStateTimer = setTimeout(() => {
    windowStateTimer = null
    void persistWindowState(win)
  }, WINDOW_STATE_SAVE_DELAY)
}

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

async function createWindow(): Promise<void> {
  const preferences = (await store.read()).preferences
  const windowState = parseWindowState(preferences)
  const restoreBounds = getRestoreBounds(windowState)
  mainWindow = new BrowserWindow({
    ...restoreBounds,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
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

  const scheduleSave = (): void => {
    if (mainWindow) {
      scheduleWindowStateSave(mainWindow)
    }
  }
  mainWindow.on('resize', scheduleSave)
  mainWindow.on('move', scheduleSave)
  mainWindow.on('maximize', scheduleSave)
  mainWindow.on('unmaximize', scheduleSave)
  mainWindow.on('enter-full-screen', scheduleSave)
  mainWindow.on('leave-full-screen', scheduleSave)

  mainWindow.on('ready-to-show', () => {
    if (!mainWindow) {
      return
    }
    if (windowState?.maximized) {
      mainWindow.maximize()
    }
    mainWindow.show()
    if (windowState?.fullscreen) {
      mainWindow.setFullScreen(true)
    }
  })
  mainWindow.on('close', () => {
    if (!flushing && mainWindow) {
      void persistWindowState(mainWindow)
    }
  })
  mainWindow.on('closed', () => {
    clearWindowStateTimer()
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
  await createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow().catch((cause) => {
        console.error('[main] 创建窗口失败：', cause)
      })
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
    .then(() => persistWindowState(mainWindow))
    .then(() => store.flush())
    .catch((cause) => {
      console.error('[main] 退出前写入本地数据失败：', cause)
    })
    .finally(() => app.quit())
})
