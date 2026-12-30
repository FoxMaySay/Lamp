/**
 * Local SQLite persistence for todos.
 *
 * The connection lives for the app session and is opened only after `app.whenReady()`. Schema
 * changes are applied sequentially through `PRAGMA user_version`, each inside its own transaction.
 */

import type { Todo, TodoFilter } from '../shared/types'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA_VERSION = 1

let database: DatabaseSync | null = null

interface TodoRow {
  id: number
  title: string
  completed: number
  created_at: string
  updated_at: string
}

export class UnsupportedDatabaseVersionError extends Error {
  constructor(version: number) {
    super(`The database schema version ${version} is newer than this app supports.`)
    this.name = 'UnsupportedDatabaseVersionError'
  }
}

export function openDatabase(filePath: string): void {
  const db = new DatabaseSync(filePath)

  try {
    db.exec('PRAGMA journal_mode = WAL')
    migrate(db)
  }
  catch (cause) {
    db.close()
    throw cause
  }

  database = db
}

export function closeDatabase(): void {
  database?.close()
  database = null
}

export function listTodos(filter: TodoFilter): Todo[] {
  const db = requireDatabase()
  let where = ''
  if (filter === 'active') {
    where = 'WHERE completed = 0'
  }
  else if (filter === 'completed') {
    where = 'WHERE completed = 1'
  }
  const rows = db
    .prepare(`SELECT id, title, completed, created_at, updated_at FROM todos ${where} ORDER BY created_at ASC, id ASC`)
    .all()

  return rows.map(readTodoRow)
}

export function createTodo(title: string): Todo {
  const db = requireDatabase()
  const now = new Date().toISOString()
  const result = db
    .prepare('INSERT INTO todos (title, completed, created_at, updated_at) VALUES (?, 0, ?, ?)')
    .run(title, now, now)
  const todo = findTodo(Number(result.lastInsertRowid))

  if (!todo) {
    throw new Error('The inserted todo could not be read back.')
  }

  return todo
}

export function renameTodo(id: number, title: string): Todo | null {
  const db = requireDatabase()
  const result = db
    .prepare('UPDATE todos SET title = ?, updated_at = ? WHERE id = ?')
    .run(title, new Date().toISOString(), id)

  return Number(result.changes) > 0
    ? findTodo(id)
    : null
}

export function setTodoCompleted(id: number, completed: boolean): Todo | null {
  const db = requireDatabase()
  const result = db
    .prepare('UPDATE todos SET completed = ?, updated_at = ? WHERE id = ?')
    .run(completed ? 1 : 0, new Date().toISOString(), id)

  return Number(result.changes) > 0
    ? findTodo(id)
    : null
}

export function deleteTodo(id: number): boolean {
  const db = requireDatabase()
  const result = db.prepare('DELETE FROM todos WHERE id = ?').run(id)
  return Number(result.changes) > 0
}

function migrate(db: DatabaseSync): void {
  const version = readUserVersion(db)

  if (version > SCHEMA_VERSION) {
    throw new UnsupportedDatabaseVersionError(version)
  }

  const migrations: Array<(connection: DatabaseSync) => void> = [
    (connection) => {
      connection.exec(`
        CREATE TABLE todos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `)
    },
  ]

  for (let target = version + 1; target <= SCHEMA_VERSION; target += 1) {
    const migration = migrations[target - 1]

    if (!migration) {
      throw new Error(`Missing migration for schema version ${target}.`)
    }

    db.exec('BEGIN IMMEDIATE')
    try {
      migration(db)
      db.exec(`PRAGMA user_version = ${target}`)
      db.exec('COMMIT')
    }
    catch (cause) {
      db.exec('ROLLBACK')
      throw cause
    }
  }
}

function readUserVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get()

  if (!row || typeof row !== 'object') {
    throw new Error('Unable to read the database schema version.')
  }

  const version = (row as Record<string, unknown>).user_version
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    throw new TypeError('The database schema version is invalid.')
  }

  return version
}

function findTodo(id: number): Todo | null {
  const row = requireDatabase()
    .prepare('SELECT id, title, completed, created_at, updated_at FROM todos WHERE id = ?')
    .get(id)

  return row
    ? readTodoRow(row)
    : null
}

function readTodoRow(value: unknown): Todo {
  if (!value || typeof value !== 'object') {
    throw new Error('The database returned an invalid todo row.')
  }

  const row = value as Partial<Record<keyof TodoRow, unknown>>
  if (
    typeof row.id !== 'number'
    || typeof row.title !== 'string'
    || (row.completed !== 0 && row.completed !== 1)
    || typeof row.created_at !== 'string'
    || typeof row.updated_at !== 'string'
  ) {
    throw new Error('The database returned an invalid todo row.')
  }

  return {
    id: row.id,
    title: row.title,
    completed: row.completed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function requireDatabase(): DatabaseSync {
  if (!database) {
    throw new Error('The task database is not open.')
  }

  return database
}
