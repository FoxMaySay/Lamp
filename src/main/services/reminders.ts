/**
 * Persists the daily reminder settings and checks the live task list for native notifications.
 *
 * A running app checks again on resume and only catches up for the current local day.
 * Legacy daily markers still apply until the saved reminder time changes.
 */

import type { TaskDto, TaskReminderSettingsDto } from '@shared/types'
import type { LocalStore } from '../data/store'
import messages from '@shared/i18n/task-reminders.json'
import { toLocalDateKey } from '@shared/utils/date'
import { isTaskOpen, sortTasks, taskDueToday } from '@shared/utils/task'
import { app, Notification, powerMonitor } from 'electron'
import { DomainError } from './errors'
import { readBoolPreference } from './preferences'

const PREF_ENABLED = 'lamp:reminders.tasks.enabled'
const PREF_TIME = 'lamp:reminders.tasks.time'
const PREF_LAST_CHECKED_SLOT = 'lamp:reminders.tasks.lastCheckedSlot'
const PREF_LEGACY_LAST_NOTIFIED_ON = 'lamp:reminders.tasks.lastNotifiedOn'
const DEFAULT_TIME = '18:00'
const MINUTE_MS = 60_000
const NOTIFICATION_CONFIRMATION_TIMEOUT_MS = 10_000
const MAX_NOTIFICATION_TASKS = 3
const MAX_NOTIFICATION_TITLE_LENGTH = 40

function isReminderTime(value: unknown): value is string {
  return typeof value === 'string' && value.length === 5 && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value)
}

function readSettings(preferences: Record<string, string>): TaskReminderSettingsDto {
  const time = preferences[PREF_TIME]
  return {
    enabled: readBoolPreference(preferences, PREF_ENABLED, false),
    time: isReminderTime(time)
      ? time
      : DEFAULT_TIME,
  }
}

export async function getTaskReminderSettings(store: LocalStore): Promise<TaskReminderSettingsDto> {
  return readSettings((await store.read()).preferences)
}

export async function updateTaskReminderSettings(
  store: LocalStore,
  input: unknown,
): Promise<TaskReminderSettingsDto> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new DomainError('INVALID_SETTINGS_INPUT', { field: 'body' })
  }
  if (!('enabled' in input) || typeof input.enabled !== 'boolean') {
    throw new DomainError('INVALID_SETTINGS_INPUT', { field: 'enabled' })
  }
  if (!('time' in input) || !isReminderTime(input.time)) {
    throw new DomainError('INVALID_SETTINGS_INPUT', { field: 'time' })
  }
  const { enabled, time } = input
  return store.update(({ preferences }) => {
    if (readSettings(preferences).time !== time) {
      delete preferences[PREF_LAST_CHECKED_SLOT]
      delete preferences[PREF_LEGACY_LAST_NOTIFIED_ON]
    }
    preferences[PREF_ENABLED] = String(enabled)
    preferences[PREF_TIME] = time
    return { enabled, time }
  }, ['app_preferences'])
}

async function showNotification(tasks: TaskDto[]): Promise<void> {
  const locale = app.getLocale().toLowerCase().startsWith('zh')
    ? 'zh'
    : 'en'
  const copy = messages[locale]
  const numberFormat = new Intl.NumberFormat(locale)
  const segmenter = new Intl.Segmenter(locale)
  const lines = sortTasks(tasks).slice(0, MAX_NOTIFICATION_TASKS).map(({ title }) => {
    const label = title.replace(/\s+/gu, ' ').trim()
    const characters = Array.from(segmenter.segment(label), part => part.segment)
    const preview = characters.length > MAX_NOTIFICATION_TITLE_LENGTH
      ? `${characters.slice(0, MAX_NOTIFICATION_TITLE_LENGTH).join('')}…`
      : label
    return `• ${preview}`
  })
  const remaining = tasks.length - lines.length
  if (remaining > 0) {
    lines.push(copy.moreTasks.replace('{count}', numberFormat.format(remaining)))
  }
  const notification = new Notification({
    title: copy.title.replace('{count}', numberFormat.format(tasks.length)),
    body: lines.join('\n'),
  })
  let confirmationTimer: ReturnType<typeof setTimeout> | undefined
  try {
    await new Promise<void>((resolve, reject) => {
      notification.once('show', () => resolve())
      notification.once('failed', (_event, error) => reject(new Error(error)))
      confirmationTimer = setTimeout(() => {
        reject(new Error('Timed out waiting for the system notification to show'))
      }, NOTIFICATION_CONFIRMATION_TIMEOUT_MS)
      notification.show()
    })
  }
  finally {
    clearTimeout(confirmationTimer)
    notification.removeAllListeners('show')
    notification.removeAllListeners('failed')
  }
}

export function startTaskReminders(store: LocalStore): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let checking = false
  let unrecordedShownSlot: string | undefined

  async function check(): Promise<void> {
    const { preferences, tasks } = await store.read()
    const { enabled, time } = readSettings(preferences)
    if (stopped || !enabled || !Notification.isSupported()) {
      return
    }

    const now = new Date()
    const today = toLocalDateKey(now)
    const localTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    const slot = `${today}T${time}`
    if (
      localTime < time
      || preferences[PREF_LAST_CHECKED_SLOT] === slot
      || preferences[PREF_LEGACY_LAST_NOTIFIED_ON] === today
    ) {
      return
    }

    if (unrecordedShownSlot !== slot) {
      const unfinished = tasks.filter(task => task.deletedAt === null && isTaskOpen(task) && taskDueToday(task, today))
      if (unfinished.length > 0) {
        await showNotification(unfinished)
        unrecordedShownSlot = slot
      }
    }
    if (!stopped) {
      await store.setPreference(PREF_LAST_CHECKED_SLOT, slot)
      unrecordedShownSlot = undefined
    }
  }

  function run(): void {
    clearTimeout(timer)
    if (stopped || checking) {
      return
    }
    checking = true
    void check().catch((cause) => {
      console.error('[reminders] Failed to check task reminders:', cause)
    }).finally(() => {
      checking = false
      if (!stopped) {
        timer = setTimeout(run, MINUTE_MS - Date.now() % MINUTE_MS)
      }
    })
  }

  powerMonitor.on('resume', run)
  run()
  return () => {
    stopped = true
    clearTimeout(timer)
    powerMonitor.off('resume', run)
  }
}
