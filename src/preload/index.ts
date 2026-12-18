/**
 * Preload bridge: exposes the narrow `window.api` surface through contextBridge.
 *
 * The renderer never receives ipcRenderer or require. Each method mirrors one handler in
 * src/main/ipc.ts and is typed by ElectronApi; a rejected invoke is folded back into the ApiResult
 * failure shape with INTERNAL_ERROR so callers only ever branch on `ok`.
 */

import type { IpcRendererEvent } from 'electron'
import type {
  AiChatEvent,
  AiChatStartResult,
  AiConfigDto,
  AiConfigUpdateInput,
  ApiResult,
  AppInfo,
  ElectronApi,
  ProfileUpdateInput,
  SavedFile,
  SavePdfPayload,
  SaveTextPayload,
  ScriptAiEditDto,
  ScriptAiEditResultDto,
  ScriptCharacterDto,
  ScriptCharacterRosterEntry,
  ScriptDetailDto,
  ScriptDto,
  ScriptExportDto,
  ScriptListDto,
  ScriptOutlineDto,
  ScriptSceneDto,
  ScriptSceneSummaryDto,
  ScriptStoryboardDto,
  SkillCreateInput,
  SkillDto,
  SkillImportInput,
  SkillsOverviewDto,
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

  openUserData: () => invoke<null>('shell:open-user-data'),

  scripts: {
    list: () => invoke<ScriptListDto[]>('scripts:list'),
    detail: scriptId => invoke<ScriptDetailDto>('scripts:detail', scriptId),
    create: input => invoke<ScriptDto>('scripts:create', input),
    update: (scriptId, input) => invoke<ScriptDto>('scripts:update', scriptId, input),
    remove: scriptId => invoke<null>('scripts:delete', scriptId),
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
    roster: scriptId => invoke<ScriptCharacterRosterEntry[]>('characters:roster', scriptId),
  },

  outline: {
    get: scriptId => invoke<ScriptOutlineDto>('outline:get', scriptId),
    save: (scriptId, input) => invoke<ScriptOutlineDto>('outline:save', scriptId, input),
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

  profile: {
    get: () => invoke('profile:get'),
    save: (input: ProfileUpdateInput) => invoke('profile:save', input),
  },

  skills: {
    overview: () => invoke<SkillsOverviewDto>('skills:overview'),
    setEnabled: (skillId: string, enabled: boolean) => invoke<SkillDto>('skills:set-enabled', skillId, enabled),
    installCatalog: (catalogId: string) => invoke<SkillDto>('skills:install-catalog', catalogId),
    create: (input: SkillCreateInput) => invoke<SkillDto>('skills:create', input),
    importFile: (input: SkillImportInput) => invoke<SkillDto>('skills:import', input),
    remove: (skillId: string) => invoke<null>('skills:remove', skillId),
  },

  ai: {
    config: {
      get: () => invoke<AiConfigDto>('ai-config:get'),
      save: (input: AiConfigUpdateInput) => invoke<AiConfigDto>('ai-config:save', input),
    },
    chat: {
      start: payload => invoke<AiChatStartResult>('ai-chat:start', payload),
      abort: (runId: string) => invoke<null>('ai-chat:abort', runId),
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
