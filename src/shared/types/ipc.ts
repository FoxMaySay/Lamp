/**
 * `window.api` contract: one method per IPC channel, plus the channel names it invokes.
 */

import type { ApiResult } from './api'
import type { AppInfo } from './app'

export const IPC_CHANNELS = {
  appInfo: 'app:info',
} as const

export interface ElectronApi {
  info: () => Promise<ApiResult<AppInfo>>
}
