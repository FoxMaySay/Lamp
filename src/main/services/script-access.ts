/**
 * Record lookup and timestamp rules shared by every script sub-domain.
 *
 * A missing script and a script the caller does not own are the same failure for a local app; both
 * surface as SCRIPT_NOT_FOUND. `touchScript` is the single place that records a content edit, so
 * starring or archiving never reorders the workspace list.
 */

import type { ScriptRecord, ScriptSceneRecord, StoreFile } from '../data/store'
import { DomainError } from './errors'

export function requireScript(state: StoreFile, scriptId: string): ScriptRecord {
  const script = state.scripts.find(record => record.id === scriptId)
  if (!script || script.deletedAt !== null) {
    throw new DomainError('SCRIPT_NOT_FOUND')
  }
  return script
}

export function requireScriptRecord(state: StoreFile, scriptId: string): ScriptRecord {
  const script = state.scripts.find(record => record.id === scriptId)
  if (!script) {
    throw new DomainError('SCRIPT_NOT_FOUND')
  }
  return script
}

export function requireTrashedScript(state: StoreFile, scriptId: string): ScriptRecord {
  const script = requireScriptRecord(state, scriptId)
  if (script.deletedAt === null) {
    throw new DomainError('SCRIPT_NOT_FOUND')
  }
  return script
}

export function requireScene(script: ScriptRecord, sceneId: string): ScriptSceneRecord {
  const scene = script.scenes.find(record => record.id === sceneId)
  if (!scene) {
    throw new DomainError('SCRIPT_SCENE_NOT_FOUND')
  }
  return scene
}

export function touchScript(script: ScriptRecord, now: string): void {
  script.updatedAt = now
}

export function sortScenes(scenes: ScriptSceneRecord[]): ScriptSceneRecord[] {
  return [...scenes].sort((a, b) =>
    a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
  )
}
