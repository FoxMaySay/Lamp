/**
 * Tasks migration category: task projects and personal tasks with status, priority, starring, a
 * local due date and soft-delete timestamps used by the deleted-task bin.
 */

export const TABLES_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'done', 'canceled')),
  priority INTEGER NOT NULL DEFAULT 0 CHECK (priority IN (0, 1, 2, 3, 4)),
  starred INTEGER NOT NULL DEFAULT 0 CHECK (starred IN (0, 1)),
  due_date TEXT CHECK (due_date IS NULL OR due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
`

export const INDEXES_SQL = ''

export const BACKLOG_STATUS_MIGRATION_SQL = `
UPDATE tasks
SET status = 'todo'
WHERE status = 'backlog';
`

export const RECONCILED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['projects', 'deleted_at', 'TEXT'],
  ['tasks', 'project_id', 'TEXT'],
  ['tasks', 'starred', 'INTEGER NOT NULL DEFAULT 0 CHECK (starred IN (0, 1))'],
  ['tasks', 'deleted_at', 'TEXT'],
]
