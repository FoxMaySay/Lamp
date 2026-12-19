/**
 * Character-domain migration category: character cards and their directed relations.
 */

export const TABLES_SQL = `
CREATE TABLE IF NOT EXISTS script_characters (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  speech_style TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_character_relations (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  from_character_id TEXT NOT NULL REFERENCES script_characters(id) ON DELETE CASCADE,
  to_character_id TEXT NOT NULL REFERENCES script_characters(id) ON DELETE CASCADE,
  relation TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (from_character_id <> to_character_id)
);
`

export const INDEXES_SQL = `
CREATE INDEX IF NOT EXISTS idx_script_characters_script
  ON script_characters(script_id);

CREATE INDEX IF NOT EXISTS idx_script_character_relations_script
  ON script_character_relations(script_id);
`

export const RECONCILED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['script_characters', 'speech_style', `TEXT NOT NULL DEFAULT ''`],
  ['script_characters', 'image', `TEXT NOT NULL DEFAULT ''`],
]
