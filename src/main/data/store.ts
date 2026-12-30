/**
 * Local SQLite store: preferences, inspiration notes, task projects and personal tasks live in one
 * database under `userData`, loaded once per run.
 *
 * Each mutation runs in memory and is then persisted as one immediate transaction, so a failed
 * write restores the previous snapshot and the IPC caller learns about it. Callers pass the affected
 * tables to `update` so a task edit never rewrites notes or preferences. The database uses
 * `node:sqlite` (bundled with Electron's Node), which needs no native rebuild on macOS or Windows.
 * An unreadable database is moved aside as `*.corrupt-<timestamp>` and the app starts empty.
 * `setPreference` writes a single preference row for frequent callers such as window bounds saves.
 * Every full-table rewrite deletes only the selected tables and re-inserts them inside the same
 * `BEGIN IMMEDIATE ... COMMIT` transaction.
 */

import type { TaskPriority, TaskRecurrence, TaskStatus } from '@shared/types'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isTaskPriority, isTaskRecurrence, isTaskStatus } from '@shared/types'
import { app } from 'electron'
import { DomainError } from '../services/errors'
import { SCHEMA_SQL } from './schema'

export interface NoteRecord {
  id: string
  content: string
  height: number
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export interface TaskRecord {
  id: string
  projectId: string | null
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  starred: boolean
  dueDate: string | null
  recurrence: TaskRecurrence
  recurrenceAnchorDay: number | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface ProjectRecord {
  id: string
  name: string
  position: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface StoreFile {
  version: 1
  preferences: Record<string, string>
  notes: NoteRecord[]
  projects: ProjectRecord[]
  tasks: TaskRecord[]
}

export type StoreTable = 'app_preferences' | 'notes' | 'projects' | 'tasks'

const STORE_TABLES: readonly StoreTable[] = [
  'app_preferences',
  'notes',
  'projects',
  'tasks',
]
const DB_FILE = 'lamp.db'

function corruptStamp(): string {
  return new Date().toISOString().replace(/[:.]/gu, '-')
}

function describe(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : String(cause)
}

function text(row: Record<string, unknown>, column: string): string {
  const value = row[column]
  if (typeof value !== 'string') {
    throw new TypeError(`Unexpected SQLite column type: ${column}`)
  }
  return value
}

function textOrNull(row: Record<string, unknown>, column: string): string | null {
  const value = row[column]
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value !== 'string') {
    throw new TypeError(`Unexpected SQLite column type: ${column}`)
  }
  return value
}

function integer(row: Record<string, unknown>, column: string): number {
  const value = row[column]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`Unexpected SQLite column type: ${column}`)
  }
  return value
}

function integerOrNull(row: Record<string, unknown>, column: string): number | null {
  const value = row[column]
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new TypeError(`Unexpected SQLite column type: ${column}`)
  }
  return value
}

function backupDatabase(filePath: string): void {
  const stamp = corruptStamp()
  for (const suffix of ['', '-wal', '-shm']) {
    const source = `${filePath}${suffix}`
    if (!existsSync(source)) {
      continue
    }
    try {
      renameSync(source, `${source}.corrupt-${stamp}`)
    }
    catch (cause) {
      console.error(`[store] Failed to back up corrupt database file ${source}:`, describe(cause))
    }
  }
}

export class LocalStore {
  private state: StoreFile | null = null
  private loading: Promise<StoreFile> | null = null
  private db: DatabaseSync | null = null

  get filePath(): string {
    return join(app.getPath('userData'), DB_FILE)
  }

  async read(): Promise<StoreFile> {
    if (this.state) {
      return this.state
    }
    this.loading ??= this.load()
    return this.loading
  }

  async update<T>(
    mutate: (state: StoreFile) => T,
    tables: readonly StoreTable[] = STORE_TABLES,
  ): Promise<T> {
    const state = await this.read()
    const snapshot = structuredClone(state)
    let result: T
    try {
      result = mutate(state)
    }
    catch (cause) {
      Object.assign(state, snapshot)
      throw cause
    }
    try {
      writeGraph(this.requireDb(), state, tables)
    }
    catch (cause) {
      Object.assign(state, snapshot)
      throw new DomainError('STORE_WRITE_FAILED', {
        path: this.filePath,
        cause: describe(cause),
      })
    }
    return result
  }

  async setPreference(key: string, value: string): Promise<void> {
    const state = await this.read()
    const previous = state.preferences[key]
    if (previous === value) {
      return
    }
    const db = this.requireDb()
    state.preferences[key] = value
    try {
      db.prepare(`
        INSERT INTO app_preferences (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(key, value)
    }
    catch (cause) {
      if (previous === undefined) {
        delete state.preferences[key]
      }
      else {
        state.preferences[key] = previous
      }
      throw new DomainError('STORE_WRITE_FAILED', {
        path: this.filePath,
        cause: describe(cause),
      })
    }
  }

  async flush(): Promise<void> {
    this.close()
  }

  async compact(): Promise<void> {
    await this.read()
    const db = this.requireDb()
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    db.exec('VACUUM')
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  }

  close(): void {
    if (!this.db) {
      return
    }
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      this.db.close()
    }
    catch (cause) {
      console.error('[store] Failed to close database:', describe(cause))
    }
    this.db = null
    this.state = null
    this.loading = null
  }

  private requireDb(): DatabaseSync {
    if (!this.db) {
      throw new Error('Database is not open')
    }
    return this.db
  }

  private async load(): Promise<StoreFile> {
    try {
      this.db = this.openAt(this.filePath)
      this.state = readGraph(this.db)
    }
    catch (cause) {
      console.error('[store] Could not load database; backing it up and rebuilding:', describe(cause))
      this.close()
      backupDatabase(this.filePath)
      this.db = this.openAt(this.filePath)
      this.state = readGraph(this.db)
    }
    return this.state
  }

  private openAt(filePath: string): DatabaseSync {
    mkdirSync(dirname(filePath), { recursive: true })
    const db = new DatabaseSync(filePath)
    try {
      db.exec('PRAGMA journal_mode = WAL')
      db.exec('PRAGMA synchronous = NORMAL')
      db.exec('PRAGMA foreign_keys = ON')
      db.exec('PRAGMA busy_timeout = 5000')
      db.exec(SCHEMA_SQL)
      return db
    }
    catch (cause) {
      try {
        db.close()
      }
      catch (closeCause) {
        console.error('[store] Failed to close database:', describe(closeCause))
      }
      throw cause
    }
  }
}

function readGraph(db: DatabaseSync): StoreFile {
  const preferences: Record<string, string> = {}
  const preferenceRows = db.prepare('SELECT key, value FROM app_preferences').all()
  for (const row of preferenceRows) {
    preferences[text(row, 'key')] = text(row, 'value')
  }

  const notes: NoteRecord[] = db.prepare(`
    SELECT id, content, height, pinned, created_at, updated_at
    FROM notes
    ORDER BY pinned DESC, created_at DESC, id DESC
  `).all().map(row => ({
    id: text(row, 'id'),
    content: text(row, 'content'),
    height: integer(row, 'height'),
    pinned: integer(row, 'pinned') === 1,
    createdAt: text(row, 'created_at'),
    updatedAt: text(row, 'updated_at'),
  }))

  const projects: ProjectRecord[] = db.prepare(`
    SELECT id, name, position, created_at, updated_at, deleted_at
    FROM projects
    ORDER BY position ASC, created_at ASC, id ASC
  `).all().map(row => ({
    id: text(row, 'id'),
    name: text(row, 'name'),
    position: integer(row, 'position'),
    createdAt: text(row, 'created_at'),
    updatedAt: text(row, 'updated_at'),
    deletedAt: textOrNull(row, 'deleted_at'),
  }))

  const tasks: TaskRecord[] = db.prepare(`
    SELECT id, project_id, title, description, status, priority, starred, due_date, recurrence, recurrence_anchor_day, completed_at, created_at, updated_at, deleted_at
    FROM tasks
    ORDER BY created_at ASC, id ASC
  `).all().map((row) => {
    const status = text(row, 'status')
    if (!isTaskStatus(status)) {
      throw new TypeError('Unexpected SQLite status enum value')
    }
    const priority = integer(row, 'priority')
    if (!isTaskPriority(priority)) {
      throw new TypeError('Unexpected SQLite priority enum value')
    }
    const recurrence = text(row, 'recurrence')
    if (!isTaskRecurrence(recurrence)) {
      throw new TypeError('Unexpected SQLite recurrence enum value')
    }
    const recurrenceAnchorDay = integerOrNull(row, 'recurrence_anchor_day')
    if (recurrenceAnchorDay !== null && (recurrenceAnchorDay < 1 || recurrenceAnchorDay > 31)) {
      throw new TypeError('Unexpected SQLite recurrence anchor day')
    }
    return {
      id: text(row, 'id'),
      projectId: textOrNull(row, 'project_id'),
      title: text(row, 'title'),
      description: text(row, 'description'),
      status,
      priority,
      starred: integer(row, 'starred') === 1,
      dueDate: textOrNull(row, 'due_date'),
      recurrence,
      recurrenceAnchorDay,
      completedAt: textOrNull(row, 'completed_at'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
      deletedAt: textOrNull(row, 'deleted_at'),
    }
  })

  return {
    version: 1,
    preferences,
    notes,
    projects,
    tasks,
  }
}

function writeGraph(db: DatabaseSync, state: StoreFile, tables: readonly StoreTable[]): void {
  db.exec('BEGIN IMMEDIATE')
  try {
    if (tables.includes('app_preferences')) {
      db.exec('DELETE FROM app_preferences')
      const insertPreference = db.prepare('INSERT INTO app_preferences (key, value) VALUES (?, ?)')
      for (const [key, value] of Object.entries(state.preferences)) {
        insertPreference.run(key, value)
      }
    }

    if (tables.includes('notes')) {
      db.exec('DELETE FROM notes')
      const insertNote = db.prepare(`
        INSERT INTO notes (id, content, height, pinned, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      for (const note of state.notes) {
        insertNote.run(
          note.id,
          note.content,
          note.height,
          note.pinned ? 1 : 0,
          note.createdAt,
          note.updatedAt,
        )
      }
    }

    if (tables.includes('projects')) {
      db.exec('DELETE FROM projects')
      const insertProject = db.prepare(`
        INSERT INTO projects (id, name, position, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      for (const project of state.projects) {
        insertProject.run(
          project.id,
          project.name,
          project.position,
          project.createdAt,
          project.updatedAt,
          project.deletedAt,
        )
      }
    }

    if (tables.includes('tasks')) {
      db.exec('DELETE FROM tasks')
      const insertTask = db.prepare(`
        INSERT INTO tasks (id, project_id, title, description, status, priority, starred, due_date, recurrence, recurrence_anchor_day, completed_at, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      for (const task of state.tasks) {
        insertTask.run(
          task.id,
          task.projectId,
          task.title,
          task.description,
          task.status,
          task.priority,
          task.starred ? 1 : 0,
          task.dueDate,
          task.recurrence,
          task.recurrenceAnchorDay,
          task.completedAt,
          task.createdAt,
          task.updatedAt,
          task.deletedAt,
        )
      }
    }

    db.exec('COMMIT')
  }
  catch (cause) {
    try {
      db.exec('ROLLBACK')
    }
    catch (rollbackCause) {
      console.error('[store] Failed to roll back transaction:', describe(rollbackCause))
    }
    throw cause
  }
}
