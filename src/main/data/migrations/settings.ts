/**
 * Settings migration category: app preferences, local creator profile and inspiration notes.
 */

export const TABLES_SQL = `
CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_profile (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  nickname TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT 'short_drama',
  avatar TEXT NOT NULL DEFAULT '',
  updated_at TEXT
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
