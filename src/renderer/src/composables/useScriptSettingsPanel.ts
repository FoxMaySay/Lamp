/**
 * Open/close switch for the writing settings dialog.
 *
 * The trigger lives in the editor's toolbar while the dialog hangs on the shell, so the two need a
 * shared page-level state instead of a prop that would have to cross the router view.
 */

import { ref } from 'vue'

const open = ref(false)

export function useScriptSettingsPanel() {
  return open
}
