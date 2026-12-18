/**
 * Open/close switch for the export dialog.
 *
 * The trigger sits in the settings dialog while the dialog itself hangs on the shell, which is the
 * only layer that has the scene list and the current scene id.
 */

import { ref } from 'vue'

const open = ref(false)

export function useScriptExportPanel() {
  return open
}
