/**
 * English messages; `satisfies MessageSchema` keeps keys and types aligned with zh-CN.
 */

import type { MessageSchema } from './zh-CN'

const enUS = {
  app: {
    name: 'Quill',
  },
  header: {
    pending: '{count} open',
  },
  filters: {
    label: 'Task filters',
    all: 'All',
    active: 'Open',
    completed: 'Completed',
  },
  add: {
    label: 'New task title',
    placeholder: 'Add a task and press Enter',
    action: 'Add',
    empty: 'Task title cannot be empty',
  },
  list: {
    label: 'Task list',
    loading: 'Loading tasks…',
  },
  todo: {
    markComplete: 'Mark “{title}” as completed',
    markActive: 'Mark “{title}” as open',
    rename: 'Rename task: {title}',
    delete: 'Delete task: {title}',
    editLabel: 'Task title',
  },
  empty: {
    firstTitle: 'No tasks yet',
    firstDescription: 'Tasks stay on this computer and work offline.',
    firstAction: 'Add first task',
    activeTitle: 'No open tasks',
    activeDescription: 'Switch to All, or add a new task.',
    completedTitle: 'No completed tasks',
    completedDescription: 'Tasks appear here once they are completed.',
    viewAll: 'View all',
  },
  errors: {
    load: 'Tasks could not be loaded. Try again.',
    add: 'Task could not be added. Your input is preserved; try again.',
    rename: 'Task could not be renamed. Your input is preserved; try again.',
    toggle: 'Task status could not be updated. Try again.',
    delete: 'Task could not be deleted. Try again.',
    retry: 'Retry',
  },
  deleteDialog: {
    title: 'Delete task?',
    description: '“{title}” will be permanently deleted. This cannot be undone.',
    cancel: 'Cancel',
    confirm: 'Delete',
  },
  settings: {
    title: 'Settings',
    open: 'Open settings',
    back: 'Back to tasks',
    appearance: 'Appearance',
    theme: 'Theme',
    themeDescription: 'Choose how the interface looks.',
    themeDark: 'Dark',
    themeLight: 'Light',
    language: 'Language',
    interfaceLanguage: 'Interface language',
    languageDescription: 'Choose the language used for the interface.',
    languageZh: '简体中文',
    languageEn: 'English',
  },
} satisfies MessageSchema

export default enUS
