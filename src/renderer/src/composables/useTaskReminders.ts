/**
 * Loads and saves the daily task reminder settings over IPC.
 */

import type { TaskReminderSettingsDto } from '@shared/types'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useTaskReminders() {
  const { t } = useI18n()
  const toast = useToast()
  const settings = ref<TaskReminderSettingsDto | null>(null)
  const saving = ref(false)

  async function load(): Promise<void> {
    try {
      settings.value = await call(window.api.reminders.settings())
    }
    catch {
      toast.show({
        tone: 'error',
        title: t('app.settings.reminders.loadFailed'),
      })
    }
  }

  async function update(changes: Partial<TaskReminderSettingsDto>): Promise<void> {
    if (!settings.value || saving.value) {
      return
    }
    saving.value = true
    try {
      settings.value = await call(window.api.reminders.update({
        ...settings.value,
        ...changes,
      }))
    }
    catch {
      toast.show({
        tone: 'error',
        title: t('app.settings.reminders.saveFailed'),
      })
    }
    finally {
      saving.value = false
    }
  }

  return { settings, saving, load, update }
}
