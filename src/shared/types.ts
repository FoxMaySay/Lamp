/**
 * Type contract shared by the main process, the preload bridge and the renderer.
 *
 * Types only: nothing here survives compilation, so the three layers cannot drift apart.
 */

export interface AppInfo {
  appName: string
  appVersion: string
  electron: string
  chrome: string
  node: string
  v8: string
  platform: string
  userData: string
}

export interface OpenTextFileResult {
  canceled: boolean
  filePath?: string
  content?: string
  truncated?: boolean
}

export interface ElectronApi {
  info: () => Promise<AppInfo>
  openTextFile: () => Promise<OpenTextFileResult>
  openUserData: () => Promise<void>
  onGreeting: (callback: (message: string) => void) => () => void
}
