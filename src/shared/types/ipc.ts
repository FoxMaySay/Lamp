/**
 * `window.api` contract: one method per IPC channel, grouped by domain.
 *
 * Every method resolves to ApiResult, so a rejected invoke never escapes the bridge and the
 * renderer branches on `error.name` instead of parsing exception messages.
 */

import type {
  AiChatAttachInput,
  AiChatAttachResult,
  AiChatCancelQueuedInput,
  AiChatCompactInput,
  AiChatCompactResult,
  AiChatDrainQueueInput,
  AiChatDrainQueueResult,
  AiChatEvent,
  AiChatQueueInput,
  AiChatQueueResult,
  AiChatRetryInput,
  AiChatRetryResult,
  AiChatSendInput,
  AiChatSendResult,
  AiChatStopInput,
  AiConfigDto,
  AiConfigUpdateInput,
  AiSessionsImportLegacyInput,
  ScriptAiConversationDto,
  ScriptAiEditDto,
  ScriptAiEditResultDto,
  ScriptAiReferenceCandidate,
} from './ai'
import type { ApiResult } from './api'
import type { AppInfo, AppLocale } from './app'
import type { NoteCreateInput, NoteDto, NoteUpdateInput } from './note'
import type {
  ScriptCharacterAppearanceDto,
  ScriptCharacterCreateInput,
  ScriptCharacterDto,
  ScriptCharacterLinkedSceneDto,
  ScriptCharacterRelationDto,
  ScriptCharacterRelationInput,
  ScriptCharacterRosterEntry,
  ScriptCharacterUpdateInput,
  ScriptCreateInput,
  ScriptDetailDto,
  ScriptDto,
  ScriptExportDto,
  ScriptExportInput,
  ScriptListDto,
  ScriptLocationDto,
  ScriptLocationUpdateInput,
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
  ScriptWorldviewDto,
  ScriptWorldviewUpdateInput,
} from './script'
import type {
  ProfileDto,
  ProfileUpdateInput,
  SkillCreateInput,
  SkillDto,
  SkillImportInput,
  SkillsImportAiLegacyInput,
  SkillsOverviewDto,
  SkillUpdateInput,
  StorageOverviewDto,
  UpdateCheckResultDto,
  UpdateStateDto,
} from './settings'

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
  remove: (scriptId: string) => Promise<ApiResult<ScriptDto>>
  restore: (scriptId: string) => Promise<ApiResult<ScriptDto>>
  purge: (scriptId: string) => Promise<ApiResult<null>>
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
  update: (scriptId: string, characterId: string, input: ScriptCharacterUpdateInput) => Promise<ApiResult<ScriptCharacterDto>>
  remove: (scriptId: string, characterId: string) => Promise<ApiResult<null>>
  roster: (scriptId: string) => Promise<ApiResult<ScriptCharacterRosterEntry[]>>
  relations: (scriptId: string) => Promise<ApiResult<ScriptCharacterRelationDto[]>>
  saveRelation: (scriptId: string, input: ScriptCharacterRelationInput) => Promise<ApiResult<ScriptCharacterRelationDto>>
  removeRelation: (scriptId: string, relationId: string) => Promise<ApiResult<null>>
  appearances: (scriptId: string, characterId: string) => Promise<ApiResult<ScriptCharacterAppearanceDto[]>>
  linkedScenes: (scriptId: string, characterId: string) => Promise<ApiResult<ScriptCharacterLinkedSceneDto[]>>
}

export interface OutlineApi {
  get: (scriptId: string) => Promise<ApiResult<ScriptOutlineDto>>
  save: (scriptId: string, input: ScriptOutlineUpdateInput) => Promise<ApiResult<ScriptOutlineDto>>
}

export interface WorldviewApi {
  get: (scriptId: string) => Promise<ApiResult<ScriptWorldviewDto>>
  save: (scriptId: string, input: ScriptWorldviewUpdateInput) => Promise<ApiResult<ScriptWorldviewDto>>
}

export interface LocationsApi {
  list: (scriptId: string) => Promise<ApiResult<ScriptLocationDto[]>>
  update: (scriptId: string, locationId: string, input: ScriptLocationUpdateInput) => Promise<ApiResult<ScriptLocationDto>>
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

export interface SkillsApi {
  overview: () => Promise<ApiResult<SkillsOverviewDto>>
  setEnabled: (skillId: string, enabled: boolean) => Promise<ApiResult<SkillDto>>
  installCatalog: (catalogId: string) => Promise<ApiResult<SkillDto>>
  create: (input: SkillCreateInput) => Promise<ApiResult<SkillDto>>
  update: (skillId: string, input: SkillUpdateInput) => Promise<ApiResult<SkillDto>>
  importFile: (input: SkillImportInput) => Promise<ApiResult<SkillDto>>
  importAiLegacy: (input: SkillsImportAiLegacyInput) => Promise<ApiResult<null>>
  remove: (skillId: string) => Promise<ApiResult<null>>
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

export interface AiSessionsApi {
  list: (scriptId: string) => Promise<ApiResult<ScriptAiConversationDto[]>>
  get: (conversationId: string) => Promise<ApiResult<ScriptAiConversationDto>>
  create: (scriptId: string, title?: string) => Promise<ApiResult<ScriptAiConversationDto>>
  rename: (conversationId: string, title: string) => Promise<ApiResult<ScriptAiConversationDto>>
  remove: (conversationId: string) => Promise<ApiResult<null>>
  importLegacy: (input: AiSessionsImportLegacyInput) => Promise<ApiResult<ScriptAiConversationDto[]>>
}

export interface AiApi {
  config: {
    get: () => Promise<ApiResult<AiConfigDto>>
    save: (input: AiConfigUpdateInput) => Promise<ApiResult<AiConfigDto>>
  }
  sessions: AiSessionsApi
  context: {
    references: (scriptId: string) => Promise<ApiResult<ScriptAiReferenceCandidate[]>>
  }
  chat: {
    send: (input: AiChatSendInput) => Promise<ApiResult<AiChatSendResult>>
    queue: (input: AiChatQueueInput) => Promise<ApiResult<AiChatQueueResult>>
    cancelQueued: (input: AiChatCancelQueuedInput) => Promise<ApiResult<null>>
    drainQueue: (input: AiChatDrainQueueInput) => Promise<ApiResult<AiChatDrainQueueResult>>
    attach: (input: AiChatAttachInput) => Promise<ApiResult<AiChatAttachResult | null>>
    stop: (input: AiChatStopInput) => Promise<ApiResult<null>>
    retry: (input: AiChatRetryInput) => Promise<ApiResult<AiChatRetryResult>>
    compact: (input: AiChatCompactInput) => Promise<ApiResult<AiChatCompactResult>>
    onEvent: (listener: (event: AiChatEvent) => void) => () => void
  }
  edits: {
    apply: (scriptId: string, editId: string) => Promise<ApiResult<ScriptAiEditResultDto>>
    revert: (scriptId: string, editId: string) => Promise<ApiResult<ScriptAiEditResultDto>>
    discard: (scriptId: string, editId: string) => Promise<ApiResult<ScriptAiEditDto>>
  }
}

export interface ElectronApi {
  info: () => Promise<ApiResult<AppInfo>>
  setLocale: (locale: AppLocale) => Promise<ApiResult<null>>
  openUserData: () => Promise<ApiResult<null>>
  scripts: ScriptsApi
  scenes: ScenesApi
  characters: CharactersApi
  outline: OutlineApi
  worldview: WorldviewApi
  locations: LocationsApi
  storyboards: StoryboardsApi
  files: FilesApi
  notes: NotesApi
  profile: ProfileApi
  skills: SkillsApi
  ai: AiApi
  storage: StorageApi
  updates: UpdatesApi
}
