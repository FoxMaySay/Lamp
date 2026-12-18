/**
 * `window.api` contract: one method per IPC channel, grouped by domain.
 *
 * Every method resolves to ApiResult, so a rejected invoke never escapes the bridge and the
 * renderer branches on `error.name` instead of parsing exception messages.
 */

import type { ApiResult } from './api'
import type { AppInfo } from './app'
import type {
  ScriptCharacterCreateInput,
  ScriptCharacterDto,
  ScriptCharacterRosterEntry,
  ScriptCreateInput,
  ScriptDetailDto,
  ScriptDto,
  ScriptExportDto,
  ScriptExportInput,
  ScriptListDto,
  ScriptOutlineDto,
  ScriptOutlineUpdateInput,
  ScriptSceneCreateInput,
  ScriptSceneDto,
  ScriptSceneReorderInput,
  ScriptSceneSummaryDto,
  ScriptSceneUpdateInput,
  ScriptStoryboardCreateInput,
  ScriptStoryboardDto,
  ScriptUpdateInput,
} from './script'

export interface SaveTextPayload {
  defaultName: string
  content: string
}

export interface SavePdfPayload {
  defaultName: string
  html: string
}

export interface SavedFile {
  canceled: boolean
  filePath: string | null
}

export interface ScriptsApi {
  list: () => Promise<ApiResult<ScriptListDto[]>>
  detail: (scriptId: string) => Promise<ApiResult<ScriptDetailDto>>
  create: (input: ScriptCreateInput) => Promise<ApiResult<ScriptDto>>
  update: (scriptId: string, input: ScriptUpdateInput) => Promise<ApiResult<ScriptDto>>
  remove: (scriptId: string) => Promise<ApiResult<null>>
  export: (scriptId: string, input: ScriptExportInput) => Promise<ApiResult<ScriptExportDto>>
}

export interface ScenesApi {
  get: (scriptId: string, sceneId: string) => Promise<ApiResult<ScriptSceneDto>>
  create: (scriptId: string, input: ScriptSceneCreateInput) => Promise<ApiResult<ScriptSceneDto>>
  update: (scriptId: string, sceneId: string, input: ScriptSceneUpdateInput) => Promise<ApiResult<ScriptSceneDto>>
  remove: (scriptId: string, sceneId: string) => Promise<ApiResult<null>>
  reorder: (scriptId: string, input: ScriptSceneReorderInput) => Promise<ApiResult<ScriptSceneSummaryDto[]>>
}

export interface CharactersApi {
  list: (scriptId: string) => Promise<ApiResult<ScriptCharacterDto[]>>
  create: (scriptId: string, input: ScriptCharacterCreateInput) => Promise<ApiResult<ScriptCharacterDto>>
  roster: (scriptId: string) => Promise<ApiResult<ScriptCharacterRosterEntry[]>>
}

export interface OutlineApi {
  get: (scriptId: string) => Promise<ApiResult<ScriptOutlineDto>>
  save: (scriptId: string, input: ScriptOutlineUpdateInput) => Promise<ApiResult<ScriptOutlineDto>>
}

export interface StoryboardsApi {
  list: (scriptId: string, sceneId?: string) => Promise<ApiResult<ScriptStoryboardDto[]>>
  create: (scriptId: string, input: ScriptStoryboardCreateInput) => Promise<ApiResult<ScriptStoryboardDto>>
  remove: (scriptId: string, storyboardId: string) => Promise<ApiResult<null>>
}

export interface FilesApi {
  saveText: (payload: SaveTextPayload) => Promise<ApiResult<SavedFile>>
  savePdf: (payload: SavePdfPayload) => Promise<ApiResult<SavedFile>>
}

export interface ElectronApi {
  info: () => Promise<ApiResult<AppInfo>>
  openUserData: () => Promise<ApiResult<null>>
  scripts: ScriptsApi
  scenes: ScenesApi
  characters: CharactersApi
  outline: OutlineApi
  storyboards: StoryboardsApi
  files: FilesApi
}
