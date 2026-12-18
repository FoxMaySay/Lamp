/**
 * Live word count of the scene currently being edited, so the shell's stats reflect unsaved changes.
 *
 * The editor is inside the routed page while the stats dialog is mounted on the shell: the two are
 * sibling trees, so props cannot cross. Only "which scene, how many characters now" is shared; the
 * shell substitutes that scene into the persisted numbers instead of adding to them.
 */

import type { Ref } from 'vue'
import { ref } from 'vue'

export interface ScriptLiveScene {
  sceneId: string | null
  chars: number
}

const registry = new Map<string, Ref<ScriptLiveScene | null>>()

export function useScriptLiveScene(scriptId: string): Ref<ScriptLiveScene | null> {
  let live = registry.get(scriptId)
  if (!live) {
    live = ref<ScriptLiveScene | null>(null)
    registry.set(scriptId, live)
  }
  return live
}
