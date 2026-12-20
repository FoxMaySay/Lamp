/**
 * IPC registration: one channel per service entry point, every reply wrapped in ApiResult.
 *
 * Handlers never throw across the bridge: a domain failure keeps its stable name and a bug becomes
 * INTERNAL_ERROR after logging. Window-dependent handlers read the current window lazily so a
 * reopened window does not capture a destroyed one.
 */

import type {
  AiChatAttachResult,
  AiChatCompactResult,
  AiChatDrainQueueResult,
  AiChatQueueResult,
  AiChatRetryResult,
  AiChatSendResult,
  AiConfigUpdateInput,
  ApiResult,
  AppInfo,
  NoteCreateInput,
  NoteUpdateInput,
  ProfileUpdateInput,
  SavePdfPayload,
  SaveTextPayload,
  ScriptAiConversationDto,
  ScriptAiReferenceCandidate,
  ScriptCharacterCreateInput,
  ScriptCharacterRelationInput,
  ScriptCharacterUpdateInput,
  ScriptCreateInput,
  ScriptExportInput,
  ScriptLocationUpdateInput,
  ScriptOutlineUpdateInput,
  ScriptSceneCreateInput,
  ScriptSceneReorderInput,
  ScriptSceneUpdateInput,
  ScriptStoryboardCreateInput,
  ScriptUpdateInput,
  ScriptWorldviewUpdateInput,
  SkillCreateInput,
  SkillImportInput,
  SkillUpdateInput,
} from '@shared/types'
import type { BrowserWindow } from 'electron'
import type { LocalStore } from './data/store'
import type { AiRunner } from './services/ai-runner'
import { app, ipcMain, shell } from 'electron'
import { savePdf, saveText } from './files'
import { getAiConfig, saveAiConfig } from './services/ai-config'
import { listAiReferences } from './services/ai-context'
import { applyScriptAiEdit, discardScriptAiEdit, revertScriptAiEdit } from './services/ai-edits'
import {
  parseAiChatAttachInput,
  parseAiChatCancelQueuedInput,
  parseAiChatCompactInput,
  parseAiChatDrainQueueInput,
  parseAiChatQueueInput,
  parseAiChatRetryInput,
  parseAiChatSendInput,
  parseAiChatStopInput,
  parseAiLegacySkillImportInput,
  parseConversationTitle,
  parseLegacyImportInput,
} from './services/ai-input'
import {
  createScriptCharacter,
  deleteScriptCharacter,
  deleteScriptCharacterRelation,
  listScriptCharacterAppearances,
  listScriptCharacterLinkedScenes,
  listScriptCharacterRelations,
  listScriptCharacterRoster,
  listScriptCharacters,
  saveScriptCharacterRelation,
  updateScriptCharacter,
} from './services/character'
import { DomainError, toApiErrorPayload } from './services/errors'
import { getScriptExport } from './services/export'
import { setAppLocale } from './services/locale'
import {
  listScriptLocations,
  updateScriptLocation,
} from './services/location'
import { createNote, deleteNote, listNotes, updateNote } from './services/note'
import { getScriptOutline, saveScriptOutline } from './services/outline'
import { getProfile, saveProfile } from './services/profile'
import {
  createScriptScene,
  deleteScriptScene,
  getScriptScene,
  reorderScriptScenes,
  updateScriptScene,
} from './services/scene'
import {
  createScript,
  deleteScript,
  getScriptDetail,
  listScripts,
  purgeScript,
  restoreScript,
  updateScript,
} from './services/script'
import {
  createSkill,
  getSkillsOverview,
  importLegacyAiSkills,
  importSkill,
  installCatalogSkill,
  removeSkill,
  setSkillEnabled,
  updateSkill,
} from './services/skills'
import { compactStorage, getStorageOverview } from './services/storage'
import {
  createScriptStoryboard,
  deleteScriptStoryboard,
  listScriptStoryboards,
} from './services/storyboard'
import { checkDesktopUpdates, getUpdateState, setAutoCheckUpdates } from './services/update'
import { getScriptWorldview, saveScriptWorldview } from './services/worldview'

function asInput<T>(value: unknown): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'input', field: 'body' })
  }
  return value as T
}

function requiredId(value: unknown, field: string): string {
  if (typeof value !== 'string' || value === '' || value.length > 100)
    throw new DomainError('INVALID_AI_INPUT', { field })
  return value
}

function optionalId(value: unknown): string | undefined {
  return value === undefined || value === null
    ? undefined
    : String(value)
}

function handle<T>(channel: string, run: (...args: unknown[]) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<ApiResult<T>> => {
    try {
      return { ok: true, data: await run(...args) }
    }
    catch (cause) {
      return {
        ok: false,
        error: toApiErrorPayload(cause),
      }
    }
  })
}

export function registerIpcHandlers(store: LocalStore, runner: AiRunner, getWindow: () => BrowserWindow | null): void {
  handle<AppInfo>('app:info', () => ({
    appName: app.getName(),
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    platform: `${process.platform} ${process.arch}`,
    userData: app.getPath('userData'),
  }))

  handle<null>('app:set-locale', async (locale) => {
    await setAppLocale(store, locale)
    return null
  })

  handle<null>('shell:open-user-data', async () => {
    const userDataPath = app.getPath('userData')
    const error = await shell.openPath(userDataPath)
    if (error) {
      throw new DomainError('INTERNAL_ERROR', {
        path: userDataPath,
        cause: error,
      })
    }
    return null
  })

  handle('scripts:list', () => listScripts(store))
  handle('scripts:detail', scriptId => getScriptDetail(store, String(scriptId)))
  handle('scripts:create', input => createScript(store, asInput<ScriptCreateInput>(input)))
  handle('scripts:update', (scriptId, input) =>
    updateScript(store, String(scriptId), asInput<ScriptUpdateInput>(input)))
  handle('scripts:delete', scriptId => deleteScript(store, String(scriptId)))
  handle('scripts:restore', scriptId => restoreScript(store, String(scriptId)))
  handle('scripts:purge', scriptId => purgeScript(store, String(scriptId)))
  handle('scripts:export', (scriptId, input) =>
    getScriptExport(store, String(scriptId), asInput<ScriptExportInput>(input)))

  handle('scenes:get', (scriptId, sceneId) =>
    getScriptScene(store, String(scriptId), String(sceneId)))
  handle('scenes:create', (scriptId, input) =>
    createScriptScene(store, String(scriptId), asInput<ScriptSceneCreateInput>(input)))
  handle('scenes:update', (scriptId, sceneId, input) =>
    updateScriptScene(store, String(scriptId), String(sceneId), asInput<ScriptSceneUpdateInput>(input)))
  handle('scenes:delete', (scriptId, sceneId) =>
    deleteScriptScene(store, String(scriptId), String(sceneId)))
  handle('scenes:reorder', (scriptId, input) =>
    reorderScriptScenes(store, String(scriptId), asInput<ScriptSceneReorderInput>(input)))

  handle('characters:list', scriptId => listScriptCharacters(store, String(scriptId)))
  handle('characters:create', (scriptId, input) =>
    createScriptCharacter(store, String(scriptId), asInput<ScriptCharacterCreateInput>(input)))
  handle('characters:update', (scriptId, characterId, input) =>
    updateScriptCharacter(store, String(scriptId), String(characterId), asInput<ScriptCharacterUpdateInput>(input)))
  handle('characters:delete', (scriptId, characterId) =>
    deleteScriptCharacter(store, String(scriptId), String(characterId)))
  handle('characters:roster', scriptId => listScriptCharacterRoster(store, String(scriptId)))
  handle('characters:relations', scriptId => listScriptCharacterRelations(store, String(scriptId)))
  handle('characters:relations:save', (scriptId, input) =>
    saveScriptCharacterRelation(store, String(scriptId), asInput<ScriptCharacterRelationInput>(input)))
  handle('characters:relations:delete', (scriptId, relationId) =>
    deleteScriptCharacterRelation(store, String(scriptId), String(relationId)))
  handle('characters:appearances', (scriptId, characterId) =>
    listScriptCharacterAppearances(store, String(scriptId), String(characterId)))
  handle('characters:linked-scenes', (scriptId, characterId) =>
    listScriptCharacterLinkedScenes(store, String(scriptId), String(characterId)))

  handle('outline:get', scriptId => getScriptOutline(store, String(scriptId)))
  handle('outline:save', (scriptId, input) =>
    saveScriptOutline(store, String(scriptId), asInput<ScriptOutlineUpdateInput>(input)))

  handle('worldview:get', scriptId => getScriptWorldview(store, String(scriptId)))
  handle('worldview:save', (scriptId, input) =>
    saveScriptWorldview(store, String(scriptId), asInput<ScriptWorldviewUpdateInput>(input)))

  handle('locations:list', scriptId => listScriptLocations(store, String(scriptId)))
  handle('locations:update', (scriptId, locationId, input) =>
    updateScriptLocation(store, String(scriptId), String(locationId), asInput<ScriptLocationUpdateInput>(input)))

  handle('storyboards:list', (scriptId, sceneId) =>
    listScriptStoryboards(store, String(scriptId), optionalId(sceneId)))
  handle('storyboards:create', (scriptId, input) =>
    createScriptStoryboard(store, String(scriptId), asInput<ScriptStoryboardCreateInput>(input)))
  handle('storyboards:delete', (scriptId, storyboardId) =>
    deleteScriptStoryboard(store, String(scriptId), String(storyboardId)))

  handle('files:save-text', payload =>
    saveText(getWindow(), asInput<SaveTextPayload>(payload)))

  handle('files:save-pdf', payload =>
    savePdf(getWindow(), asInput<SavePdfPayload>(payload)))

  handle('notes:list', () => listNotes(store))
  handle('notes:create', input => createNote(store, asInput<NoteCreateInput>(input)))
  handle('notes:update', (noteId, input) =>
    updateNote(store, String(noteId), asInput<NoteUpdateInput>(input)))
  handle('notes:delete', noteId => deleteNote(store, String(noteId)))

  handle('profile:get', () => getProfile(store))
  handle('profile:save', input => saveProfile(store, asInput<ProfileUpdateInput>(input)))

  handle('skills:overview', () => getSkillsOverview(store))
  handle('skills:set-enabled', (skillId, enabled) => setSkillEnabled(store, String(skillId), enabled === true))
  handle('skills:install-catalog', catalogId => installCatalogSkill(store, String(catalogId)))
  handle('skills:create', input => createSkill(store, asInput<SkillCreateInput>(input)))
  handle('skills:update', (skillId, input) =>
    updateSkill(store, requiredId(skillId, 'skillId'), asInput<SkillUpdateInput>(input)))
  handle('skills:import', input => importSkill(store, asInput<SkillImportInput>(input)))
  handle('skills:import-ai-legacy', payload =>
    importLegacyAiSkills(store, parseAiLegacySkillImportInput(payload).skills))
  handle('skills:remove', skillId => removeSkill(store, String(skillId)))

  handle('ai-config:get', () => getAiConfig(store))
  handle('ai-config:save', input => saveAiConfig(store, asInput<AiConfigUpdateInput>(input)))
  handle<ScriptAiConversationDto[]>('ai-sessions:list', scriptId =>
    runner.listConversations(requiredId(scriptId, 'scriptId')))
  handle<ScriptAiConversationDto>('ai-sessions:get', conversationId =>
    runner.getConversation(requiredId(conversationId, 'conversationId')))
  handle<ScriptAiConversationDto>('ai-sessions:create', (scriptId, title) =>
    runner.createConversation(requiredId(scriptId, 'scriptId'), parseConversationTitle(title)))
  handle<ScriptAiConversationDto>('ai-sessions:rename', (conversationId, title) =>
    runner.renameConversation(requiredId(conversationId, 'conversationId'), parseConversationTitle(title)))
  handle<null>('ai-sessions:delete', async (conversationId) => {
    await runner.deleteConversation(requiredId(conversationId, 'conversationId'))
    return null
  })
  handle<ScriptAiConversationDto[]>('ai-sessions:import-legacy', async (payload) => {
    const parsed = parseLegacyImportInput(payload)
    return runner.importLegacy(parsed.scriptId, parsed.conversations)
  })

  handle<ScriptAiReferenceCandidate[]>('ai-context:references', scriptId =>
    listAiReferences(store, requiredId(scriptId, 'scriptId')))
  handle<AiChatSendResult>('ai-chat:send', payload => runner.send(parseAiChatSendInput(payload)))
  handle<AiChatQueueResult>('ai-chat:queue', payload => runner.queue(parseAiChatQueueInput(payload)))
  handle<null>('ai-chat:cancel-queued', async (payload) => {
    runner.cancelQueued(parseAiChatCancelQueuedInput(payload))
    return null
  })
  handle<AiChatDrainQueueResult>('ai-chat:drain-queue', payload => runner.drainQueue(parseAiChatDrainQueueInput(payload)))
  handle<AiChatAttachResult | null>('ai-chat:attach', payload => runner.attach(parseAiChatAttachInput(payload)))
  handle<null>('ai-chat:stop', (payload) => {
    runner.stop(parseAiChatStopInput(payload))
    return null
  })
  handle<AiChatRetryResult>('ai-chat:retry', payload => runner.retry(parseAiChatRetryInput(payload)))
  handle<AiChatCompactResult>('ai-chat:compact', payload => runner.compact(parseAiChatCompactInput(payload)))

  handle('ai-edits:apply', (scriptId, editId) =>
    applyScriptAiEdit(store, requiredId(scriptId, 'scriptId'), requiredId(editId, 'editId')))
  handle('ai-edits:revert', (scriptId, editId) =>
    revertScriptAiEdit(store, requiredId(scriptId, 'scriptId'), requiredId(editId, 'editId')))
  handle('ai-edits:discard', (scriptId, editId) =>
    discardScriptAiEdit(store, requiredId(scriptId, 'scriptId'), requiredId(editId, 'editId')))

  handle('storage:overview', () => getStorageOverview(store))
  handle('storage:compact', () => compactStorage(store))

  handle('updates:state', () => getUpdateState(store))
  handle('updates:set-auto-check', enabled => setAutoCheckUpdates(store, enabled === true))
  handle('updates:check', () => checkDesktopUpdates(store))
}
