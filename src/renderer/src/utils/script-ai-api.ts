/**
 * Client for the AI edit endpoints: apply, revert and discard a proposal.
 *
 * The proposal's blocks live in the main-process store, so these calls only carry ids and write
 * endpoints answer with the scene as it now stands; the editor adopts that body verbatim.
 */

import type { ScriptAiEditsClient } from '@renderer/types/script-ai'
import { call } from '@renderer/lib/api'

export function createScriptAiEditsClient(): ScriptAiEditsClient {
  return {
    apply(scriptId, editId) {
      return call(window.api.ai.edits.apply(scriptId, editId))
    },
    revert(scriptId, editId) {
      return call(window.api.ai.edits.revert(scriptId, editId))
    },
    async discard(scriptId, editId) {
      await call(window.api.ai.edits.discard(scriptId, editId))
    },
  }
}
