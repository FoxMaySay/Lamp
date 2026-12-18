/**
 * Application-level facts read by the renderer through `window.api.info()`.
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
