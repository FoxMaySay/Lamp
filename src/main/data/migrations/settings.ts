/**
 * Settings migration category: app preferences and inspiration notes.
 */

export const TABLES_SQL = `
CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  height INTEGER NOT NULL DEFAULT 200 CHECK (height > 0),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`

export const INDEXES_SQL = ''

export const RECONCILED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['notes', 'pinned', 'INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1))'],
]
