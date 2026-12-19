/**
 * Skill-library migration category: unified writing and AI-chat skills.
 */

export const TABLES_SQL = `
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  content TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  source TEXT NOT NULL CHECK (source IN ('builtin', 'created', 'imported')),
  is_core INTEGER NOT NULL DEFAULT 0 CHECK (is_core IN (0, 1)),
  content_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  handle TEXT,
  ai_exposed INTEGER NOT NULL DEFAULT 0 CHECK (ai_exposed IN (0, 1)),
  ai_pinned INTEGER NOT NULL DEFAULT 0 CHECK (ai_pinned IN (0, 1)),
  arguments_hint TEXT NOT NULL DEFAULT '',
  invocation TEXT NOT NULL DEFAULT 'both' CHECK (invocation IN ('user', 'model', 'both')),
  scope TEXT NOT NULL DEFAULT 'global'
);
`

export const INDEXES_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_skills_handle
  ON skills(lower(handle)) WHERE handle IS NOT NULL;
`

export const RECONCILED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['skills', 'handle', 'TEXT'],
  ['skills', 'ai_exposed', 'INTEGER NOT NULL DEFAULT 0 CHECK (ai_exposed IN (0, 1))'],
  ['skills', 'ai_pinned', 'INTEGER NOT NULL DEFAULT 0 CHECK (ai_pinned IN (0, 1))'],
  ['skills', 'arguments_hint', `TEXT NOT NULL DEFAULT ''`],
  ['skills', 'invocation', `TEXT NOT NULL DEFAULT 'both' CHECK (invocation IN ('user', 'model', 'both'))`],
  ['skills', 'scope', `TEXT NOT NULL DEFAULT 'global'`],
]
