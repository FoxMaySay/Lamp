/**
 * Local SQLite store: preferences, inspiration notes, task projects and personal tasks live in one
 * database under `userData`, loaded once per run.
 *
 * Each mutation runs in memory and is then persisted as one immediate transaction, so a failed
 * write restores the previous snapshot and the IPC caller learns about it. The database uses
 * `node:sqlite` (bundled with Electron's Node), which needs no native rebuild on macOS or Windows.
 * An unreadable database is moved aside as `*.corrupt-<timestamp>` and the app starts empty.
 */

import type { TaskPriority, TaskRecurrence, TaskStatus } from '@shared/types'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isTaskPriority, isTaskRecurrence, isTaskStatus } from '@shared/types'
import { app } from 'electron'
import { DomainError } from '../services/errors'
import {
  BACKLOG_STATUS_MIGRATION_SQL,
  DROP_LEGACY_TABLES_SQL,
  INDEX_SQL,
  RECONCILED_COLUMNS,
  RECURRENCE_ANCHOR_MIGRATION_SQL,
  SCHEMA_SQL,
  SCHEMA_VERSION,
} from './migrations'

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
    throw new TypeError(`SQLite 字段 ${column} 类型异常`)
  }
  return value
}

function textOrNull(row: Record<string, unknown>, column: string): string | null {
  const value = row[column]
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value !== 'string') {
    throw new TypeError(`SQLite 字段 ${column} 类型异常`)
  }
  return value
}

function integer(row: Record<string, unknown>, column: string): number {
  const value = row[column]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`SQLite 字段 ${column} 类型异常`)
  }
  return value
}

function integerOrNull(row: Record<string, unknown>, column: string): number | null {
  const value = row[column]
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new TypeError(`SQLite 字段 ${column} 类型异常`)
  }
  return value
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all()
  if (rows.some(row => text(row, 'name') === column))
    return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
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
      console.error(`[store] 备份损坏的数据库文件失败 ${source}：`, describe(cause))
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

  async update<T>(mutate: (state: StoreFile) => T): Promise<T> {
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
      writeGraph(this.requireDb(), state)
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

  /**
   * Writes a single preference row without rewriting the rest of the graph, for frequent callers
   * such as window bounds persistence.
   */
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
      console.error('[store] 关闭数据库失败：', describe(cause))
    }
    this.db = null
    this.state = null
    this.loading = null
  }

  private requireDb(): DatabaseSync {
    if (!this.db) {
      throw new Error('数据库尚未打开')
    }
    return this.db
  }

  private async load(): Promise<StoreFile> {
    const db = this.initialize()
    this.db = db
    const state = readGraph(db)
    this.state = state
    return state
  }

  private initialize(): DatabaseSync {
    const filePath = this.filePath
    try {
      return this.openAt(filePath)
    }
    catch (cause) {
      console.error('[store] 数据库无法打开，备份后重建：', describe(cause))
      backupDatabase(filePath)
      return this.openAt(filePath)
    }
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
      const version = integer(db.prepare('PRAGMA user_version').get() ?? {}, 'user_version')
      if (version > SCHEMA_VERSION) {
        throw new Error(`数据库版本 ${version} 高于当前应用支持的 ${SCHEMA_VERSION}`)
      }
      for (const [table, column, definition] of RECONCILED_COLUMNS)
        ensureColumn(db, table, column, definition)
      if (version < SCHEMA_VERSION) {
        db.exec(DROP_LEGACY_TABLES_SQL)
        db.exec(BACKLOG_STATUS_MIGRATION_SQL)
        db.exec(RECURRENCE_ANCHOR_MIGRATION_SQL)
        db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      }
      db.exec(INDEX_SQL)
      return db
    }
    catch (cause) {
      try {
        db.close()
      }
      catch (closeCause) {
        console.error('[store] 关闭数据库失败：', describe(closeCause))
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
      throw new TypeError('SQLite 字段 status 枚举异常')
    }
    const priority = integer(row, 'priority')
    if (!isTaskPriority(priority)) {
      throw new TypeError('SQLite 字段 priority 枚举异常')
    }
    const recurrence = text(row, 'recurrence')
    if (!isTaskRecurrence(recurrence)) {
      throw new TypeError('SQLite 字段 recurrence 枚举异常')
    }
    const recurrenceAnchorDay = integerOrNull(row, 'recurrence_anchor_day')
    if (recurrenceAnchorDay !== null && (recurrenceAnchorDay < 1 || recurrenceAnchorDay > 31)) {
      throw new TypeError('SQLite 字段 recurrence_anchor_day 范围异常')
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

function writeGraph(db: DatabaseSync, state: StoreFile): void {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`
      DELETE FROM notes;
      DELETE FROM tasks;
      DELETE FROM projects;
      DELETE FROM app_preferences;
    `)

    const insertPreference = db.prepare('INSERT INTO app_preferences (key, value) VALUES (?, ?)')
    const insertNote = db.prepare(`
      INSERT INTO notes (id, content, height, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const insertProject = db.prepare(`
      INSERT INTO projects (id, name, position, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const insertTask = db.prepare(`
      INSERT INTO tasks (id, project_id, title, description, status, priority, starred, due_date, recurrence, recurrence_anchor_day, completed_at, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const [key, value] of Object.entries(state.preferences)) {
      insertPreference.run(key, value)
    }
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
    db.exec('COMMIT')
  }
  catch (cause) {
    try {
      db.exec('ROLLBACK')
    }
    catch (rollbackCause) {
      console.error('[store] 回滚事务失败：', describe(rollbackCause))
    }
    throw cause
  }
}
