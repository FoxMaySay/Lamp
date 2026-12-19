/**
 * Open/closed switch for the right-rail AI panel on the writing page.
 *
 * The trigger lives in the editor toolbar while the panel hangs on the shell, so the two need a
 * shared page-level state instead of a prop that would have to cross the router view.
 */

import { useStorage } from '@vueuse/core'

const open = useStorage<boolean>('lamp:script-ai-panel-open', true)

export function useScriptAiPanel() {
  return open
}
