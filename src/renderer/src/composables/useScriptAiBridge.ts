/**
 * Bridge between the right-rail AI chat and the scene editor.
 *
 * The panel is mounted by the workbench shell as a sibling of the routed page while the scene body
 * lives inside the editor. The shell provides this object, the editor registers its handle on mount,
 * and the panel reads the scene and replaces blocks through it.
 */

import type { ScriptAiBridge, ScriptAiEditorHandle, ScriptAiScope } from '@renderer/types/script-ai'
import type { InjectionKey } from 'vue'
import { inject, provide, shallowRef } from 'vue'

const scriptAiBridgeKey: InjectionKey<ScriptAiBridge> = Symbol('script-ai-bridge')

const EMPTY_SCOPE: ScriptAiScope = { sceneId: null, sceneTitle: '', hasSelection: false }

export function provideScriptAiBridge(): ScriptAiBridge {
  const handle = shallowRef<ScriptAiEditorHandle | null>(null)
  const currentScope = shallowRef<ScriptAiScope>(EMPTY_SCOPE)

  const bridge: ScriptAiBridge = {
    scope: currentScope,
    register(next) {
      handle.value = next
    },
    unregister() {
      handle.value = null
      currentScope.value = EMPTY_SCOPE
    },
    syncScope(next) {
      currentScope.value = next
    },
    readContext() {
      return handle.value?.readAiContext() ?? null
    },
    async flush() {
      await handle.value?.flush()
    },
    replaceSceneBlocks(blocks) {
      handle.value?.replaceSceneBlocks(blocks)
    },
  }

  provide(scriptAiBridgeKey, bridge)
  return bridge
}

export function injectScriptAiBridge(): ScriptAiBridge | null {
  return inject(scriptAiBridgeKey, null)
}
