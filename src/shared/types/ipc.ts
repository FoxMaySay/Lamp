/**
 * `window.api` contract: one method per IPC channel, grouped by domain.
 *
 * Every method resolves to ApiResult, so a rejected invoke never escapes the bridge and the
 * renderer branches on `error.name` instead of parsing exception messages.
 */

import type { ApiResult } from './api'
import type { AppInfo } from './app'
import type { NoteCreateInput, NoteDto, NoteUpdateInput } from './note'
import type {
  ProfileDto,
  ProfileUpdateInput,
  StorageOverviewDto,
  UpdateCheckResultDto,
  UpdateStateDto,
} from './settings'

export interface NotesApi {
  list: () => Promise<ApiResult<NoteDto[]>>
  create: (input: NoteCreateInput) => Promise<ApiResult<NoteDto>>
  update: (noteId: string, input: NoteUpdateInput) => Promise<ApiResult<NoteDto>>
  remove: (noteId: string) => Promise<ApiResult<null>>
}

export interface ProfileApi {
  get: () => Promise<ApiResult<ProfileDto>>
  save: (input: ProfileUpdateInput) => Promise<ApiResult<ProfileDto>>
}

export interface StorageApi {
  overview: () => Promise<ApiResult<StorageOverviewDto>>
  compact: () => Promise<ApiResult<StorageOverviewDto>>
}

export interface UpdatesApi {
  state: () => Promise<ApiResult<UpdateStateDto>>
  setAutoCheck: (enabled: boolean) => Promise<ApiResult<UpdateStateDto>>
  check: () => Promise<ApiResult<UpdateCheckResultDto>>
}

export interface ElectronApi {
  info: () => Promise<ApiResult<AppInfo>>
  openUserData: () => Promise<ApiResult<null>>
  notes: NotesApi
  profile: ProfileApi
  storage: StorageApi
  updates: UpdatesApi
}
