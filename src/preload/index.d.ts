/**
 * `window.api` typing for the renderer.
 *
 * Type-only file: it emits nothing and is included by both tsconfig.node.json and
 * tsconfig.web.json, so the renderer sees the same contract the bridge implements.
 */
import type { ElectronApi } from '../shared/types'

declare global {
  interface Window {
    api: ElectronApi
  }
}

export {}
