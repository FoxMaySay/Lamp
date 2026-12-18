/**
 * Script name shown in the top bar while a workbench route is active.
 *
 * The layout writes it once the detail query resolves and after a rename, so the top bar can show
 * the live name without issuing a second detail request.
 */

import { ref } from 'vue'

const title = ref<string | null>(null)

export function useWorkbenchTitle() {
  return title
}
