/**
 * Application-level facts read by the renderer through `window.api.info()`.
 */

export interface AppInfo {
  name: string
  version: string
  platform: string
  versions: {
    electron: string
    chrome: string
    node: string
  }
}
