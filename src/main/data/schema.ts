/**
 * SQLite schema for the local data store, applied idempotently on every database open.
 *
 * Schema changes bump SCHEMA_VERSION (stored in PRAGMA user_version) and add a forward migration
 * in the store; never edit an existing table definition in place without one.
 */

export const SCHEMA_VERSION = 4

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS scripts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('SHORT_DRAMA', 'SERIES', 'SHORT_STORY', 'LONG_FORM')),
  is_starred INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_outlines (
  script_id TEXT PRIMARY KEY NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_scenes (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  blocks_json TEXT NOT NULL DEFAULT '[]',
  content TEXT NOT NULL DEFAULT '',
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_script_scenes_script_order
  ON script_scenes(script_id, sort_order);

CREATE TABLE IF NOT EXISTS script_characters (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_script_characters_script
  ON script_characters(script_id);

CREATE TABLE IF NOT EXISTS script_props (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_script_props_script
  ON script_props(script_id);

CREATE TABLE IF NOT EXISTS script_storyboards (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES script_scenes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_script_storyboards_script_scene_order
  ON script_storyboards(script_id, scene_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_script_storyboards_scene
  ON script_storyboards(scene_id);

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


CREATE TABLE IF NOT EXISTS script_ai_edits (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES script_scenes(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'applied', 'discarded', 'stale', 'reverted')),
  mode TEXT NOT NULL CHECK (mode IN ('append', 'replace')),
  base_revision TEXT NOT NULL,
  target_block_ids_json TEXT NOT NULL DEFAULT '[]',
  blocks_json TEXT NOT NULL DEFAULT '[]',
  before_blocks_json TEXT NOT NULL DEFAULT '[]',
  before_revision TEXT NOT NULL DEFAULT '',
  after_revision TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  decided_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_script_ai_edits_script ON script_ai_edits(script_id);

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
  updated_at TEXT NOT NULL
);
`
