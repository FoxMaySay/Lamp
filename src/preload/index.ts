/**
 * Preload bridge: exposes the narrow `window.api` surface through contextBridge.
 *
 * The renderer never receives ipcRenderer or require. Each method mirrors one handler in
 * src/main/ipc.ts and is typed by ElectronApi; a rejected invoke is folded back into the ApiResult
 * failure shape with INTERNAL_ERROR so callers only ever branch on `ok`.
 */

import type { IpcRendererEvent } from 'electron'
import type {
  AiChatAttachResult,
  AiChatCompactResult,
  AiChatDrainQueueResult,
  AiChatEvent,
  AiChatQueueResult,
  AiChatRetryResult,
  AiChatSendResult,
  AiConfigDto,
  AiConfigUpdateInput,
  AiSessionsImportLegacyInput,
  ApiResult,
  AppInfo,
  AppLocale,
  ElectronApi,
  NoteCreateInput,
  NoteDto,
  NoteUpdateInput,
  ProfileUpdateInput,
  SavedFile,
  SavePdfPayload,
  SaveTextPayload,
  ScriptAiConversationDto,
  ScriptAiEditDto,
  ScriptAiEditResultDto,
  ScriptAiReferenceCandidate,
  ScriptCharacterAppearanceDto,
  ScriptCharacterDto,
  ScriptCharacterLinkedSceneDto,
  ScriptCharacterRelationDto,
  ScriptCharacterRelationInput,
  ScriptCharacterRosterEntry,
  ScriptCharacterUpdateInput,
  ScriptDetailDto,
  ScriptDto,
  ScriptExportDto,
  ScriptListDto,
  ScriptLocationDto,
  ScriptLocationUpdateInput,
  ScriptOutlineDto,
  ScriptSceneDto,
  ScriptSceneSummaryDto,
  ScriptStoryboardDto,
  ScriptWorldviewDto,
  ScriptWorldviewUpdateInput,
  SkillCreateInput,
  SkillDto,
  SkillImportInput,
  SkillsImportAiLegacyInput,
  SkillsOverviewDto,
  SkillUpdateInput,
  StorageOverviewDto,
  UpdateCheckResultDto,
  UpdateStateDto,
} from '../shared/types'
import { contextBridge, ipcRenderer } from 'electron'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<ApiResult<T>> {
  try {
    return await ipcRenderer.invoke(channel, ...args) as ApiResult<T>
  }
  catch (cause) {
    return {
      ok: false,
      error: {
        name: 'INTERNAL_ERROR',
        message: cause instanceof Error
          ? cause.message
          : String(cause),
      },
    }
  }
}

const api: ElectronApi = {
  info: () => invoke<AppInfo>('app:info'),

  setLocale: (locale: AppLocale) => invoke<null>('app:set-locale', locale),

  openUserData: () => invoke<null>('shell:open-user-data'),

  scripts: {
    list: () => invoke<ScriptListDto[]>('scripts:list'),
    detail: scriptId => invoke<ScriptDetailDto>('scripts:detail', scriptId),
    create: input => invoke<ScriptDto>('scripts:create', input),
    update: (scriptId, input) => invoke<ScriptDto>('scripts:update', scriptId, input),
    remove: scriptId => invoke<ScriptDto>('scripts:delete', scriptId),
    restore: scriptId => invoke<ScriptDto>('scripts:restore', scriptId),
    purge: scriptId => invoke<null>('scripts:purge', scriptId),
    export: (scriptId, input) => invoke<ScriptExportDto>('scripts:export', scriptId, input),
  },

  scenes: {
    get: (scriptId, sceneId) => invoke<ScriptSceneDto>('scenes:get', scriptId, sceneId),
    create: (scriptId, input) => invoke<ScriptSceneDto>('scenes:create', scriptId, input),
    update: (scriptId, sceneId, input) => invoke<ScriptSceneDto>('scenes:update', scriptId, sceneId, input),
    remove: (scriptId, sceneId) => invoke<null>('scenes:delete', scriptId, sceneId),
    reorder: (scriptId, input) => invoke<ScriptSceneSummaryDto[]>('scenes:reorder', scriptId, input),
  },

  characters: {
    list: scriptId => invoke<ScriptCharacterDto[]>('characters:list', scriptId),
    create: (scriptId, input) => invoke<ScriptCharacterDto>('characters:create', scriptId, input),
    update: (scriptId, characterId, input: ScriptCharacterUpdateInput) => invoke<ScriptCharacterDto>('characters:update', scriptId, characterId, input),
    remove: (scriptId, characterId) => invoke<null>('characters:delete', scriptId, characterId),
    roster: scriptId => invoke<ScriptCharacterRosterEntry[]>('characters:roster', scriptId),
    relations: scriptId => invoke<ScriptCharacterRelationDto[]>('characters:relations', scriptId),
    saveRelation: (scriptId, input: ScriptCharacterRelationInput) => invoke<ScriptCharacterRelationDto>('characters:relations:save', scriptId, input),
    removeRelation: (scriptId, relationId) => invoke<null>('characters:relations:delete', scriptId, relationId),
    appearances: (scriptId, characterId) => invoke<ScriptCharacterAppearanceDto[]>('characters:appearances', scriptId, characterId),
    linkedScenes: (scriptId, characterId) => invoke<ScriptCharacterLinkedSceneDto[]>('characters:linked-scenes', scriptId, characterId),
  },

  outline: {
    get: scriptId => invoke<ScriptOutlineDto>('outline:get', scriptId),
    save: (scriptId, input) => invoke<ScriptOutlineDto>('outline:save', scriptId, input),
  },

  worldview: {
    get: scriptId => invoke<ScriptWorldviewDto>('worldview:get', scriptId),
    save: (scriptId, input: ScriptWorldviewUpdateInput) => invoke<ScriptWorldviewDto>('worldview:save', scriptId, input),
  },

  locations: {
    list: scriptId => invoke<ScriptLocationDto[]>('locations:list', scriptId),
    update: (scriptId, locationId, input: ScriptLocationUpdateInput) =>
      invoke<ScriptLocationDto>('locations:update', scriptId, locationId, input),
  },

  storyboards: {
    list: (scriptId, sceneId) => invoke<ScriptStoryboardDto[]>('storyboards:list', scriptId, sceneId),
    create: (scriptId, input) => invoke<ScriptStoryboardDto>('storyboards:create', scriptId, input),
    remove: (scriptId, storyboardId) => invoke<null>('storyboards:delete', scriptId, storyboardId),
  },

  files: {
    saveText: (payload: SaveTextPayload) => invoke<SavedFile>('files:save-text', payload),
    savePdf: (payload: SavePdfPayload) => invoke<SavedFile>('files:save-pdf', payload),
  },

  notes: {
    list: () => invoke<NoteDto[]>('notes:list'),
    create: (input: NoteCreateInput) => invoke<NoteDto>('notes:create', input),
    update: (noteId: string, input: NoteUpdateInput) => invoke<NoteDto>('notes:update', noteId, input),
    remove: (noteId: string) => invoke<null>('notes:delete', noteId),
  },

  profile: {
    get: () => invoke('profile:get'),
    save: (input: ProfileUpdateInput) => invoke('profile:save', input),
  },

  skills: {
    overview: () => invoke<SkillsOverviewDto>('skills:overview'),
    setEnabled: (skillId: string, enabled: boolean) => invoke<SkillDto>('skills:set-enabled', skillId, enabled),
    installCatalog: (catalogId: string) => invoke<SkillDto>('skills:install-catalog', catalogId),
    create: (input: SkillCreateInput) => invoke<SkillDto>('skills:create', input),
    update: (skillId: string, input: SkillUpdateInput) => invoke<SkillDto>('skills:update', skillId, input),
    importFile: (input: SkillImportInput) => invoke<SkillDto>('skills:import', input),
    importAiLegacy: (input: SkillsImportAiLegacyInput) => invoke<null>('skills:import-ai-legacy', input),
    remove: (skillId: string) => invoke<null>('skills:remove', skillId),
  },

  ai: {
    config: {
      get: () => invoke<AiConfigDto>('ai-config:get'),
      save: (input: AiConfigUpdateInput) => invoke<AiConfigDto>('ai-config:save', input),
    },
    sessions: {
      list: (scriptId: string) => invoke<ScriptAiConversationDto[]>('ai-sessions:list', scriptId),
      get: (conversationId: string) => invoke<ScriptAiConversationDto>('ai-sessions:get', conversationId),
      create: (scriptId: string, title?: string) => invoke<ScriptAiConversationDto>('ai-sessions:create', scriptId, title),
      rename: (conversationId: string, title: string) =>
        invoke<ScriptAiConversationDto>('ai-sessions:rename', conversationId, title),
      remove: (conversationId: string) => invoke<null>('ai-sessions:delete', conversationId),
      importLegacy: (input: AiSessionsImportLegacyInput) =>
        invoke<ScriptAiConversationDto[]>('ai-sessions:import-legacy', input),
    },
    context: {
      references: (scriptId: string) => invoke<ScriptAiReferenceCandidate[]>('ai-context:references', scriptId),
    },
    chat: {
      send: input => invoke<AiChatSendResult>('ai-chat:send', input),
      queue: input => invoke<AiChatQueueResult>('ai-chat:queue', input),
      cancelQueued: input => invoke<null>('ai-chat:cancel-queued', input),
      drainQueue: input => invoke<AiChatDrainQueueResult>('ai-chat:drain-queue', input),
      attach: input => invoke<AiChatAttachResult | null>('ai-chat:attach', input),
      stop: input => invoke<null>('ai-chat:stop', input),
      retry: input => invoke<AiChatRetryResult>('ai-chat:retry', input),
      compact: input => invoke<AiChatCompactResult>('ai-chat:compact', input),
      onEvent: (listener: (event: AiChatEvent) => void) => {
        const handler = (_event: IpcRendererEvent, event: AiChatEvent): void => listener(event)
        ipcRenderer.on('ai-chat:event', handler)
        return () => {
          ipcRenderer.removeListener('ai-chat:event', handler)
        }
      },
    },
    edits: {
      apply: (scriptId: string, editId: string) => invoke<ScriptAiEditResultDto>('ai-edits:apply', scriptId, editId),
      revert: (scriptId: string, editId: string) => invoke<ScriptAiEditResultDto>('ai-edits:revert', scriptId, editId),
      discard: (scriptId: string, editId: string) => invoke<ScriptAiEditDto>('ai-edits:discard', scriptId, editId),
    },
  },

  storage: {
    overview: () => invoke<StorageOverviewDto>('storage:overview'),
    compact: () => invoke<StorageOverviewDto>('storage:compact'),
  },

  updates: {
    state: () => invoke<UpdateStateDto>('updates:state'),
    setAutoCheck: (enabled: boolean) => invoke<UpdateStateDto>('updates:set-auto-check', enabled),
    check: () => invoke<UpdateCheckResultDto>('updates:check'),
  },
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
}
else {
  ;(window as unknown as { api: ElectronApi }).api = api
}
