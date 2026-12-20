/**
 * Script-domain migration category: scripts, outlines, worldviews, scenes, locations, props and storyboards.
 */

export const TABLES_SQL = `
CREATE TABLE IF NOT EXISTS scripts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('SHORT_DRAMA', 'SERIES', 'SHORT_STORY', 'LONG_FORM')),
  is_starred INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
  archived_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  cover_json TEXT
);

CREATE TABLE IF NOT EXISTS script_outlines (
  script_id TEXT PRIMARY KEY NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_worldviews (
  script_id TEXT PRIMARY KEY NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_locations (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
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

CREATE TABLE IF NOT EXISTS script_props (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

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
`

export const INDEXES_SQL = `
CREATE INDEX IF NOT EXISTS idx_script_scenes_script_order
  ON script_scenes(script_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_script_locations_script
  ON script_locations(script_id);

CREATE INDEX IF NOT EXISTS idx_script_props_script
  ON script_props(script_id);

CREATE INDEX IF NOT EXISTS idx_script_storyboards_script_scene_order
  ON script_storyboards(script_id, scene_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_script_storyboards_scene
  ON script_storyboards(scene_id);
`

export const RECONCILED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['scripts', 'deleted_at', 'TEXT'],
  ['scripts', 'cover_json', 'TEXT'],
]
