/**
 * SQLite schema for the local data store, applied idempotently on every database open.
 *
 * Schema changes bump SCHEMA_VERSION (stored in PRAGMA user_version) and add a forward migration
 * in the store; never edit an existing table definition in place without one. The AI session
 * tables are excluded from the graph rewrite in `store.ts` and written incrementally instead.
 */

export const SCHEMA_VERSION = 9

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS scripts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('SHORT_DRAMA', 'SERIES', 'SHORT_STORY', 'LONG_FORM')),
  is_starred INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
  archived_at TEXT,
  deleted_at TEXT,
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

CREATE TABLE IF NOT EXISTS app_profile (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  nickname TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT 'short_drama',
  avatar TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS script_ai_conversations (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_ai_messages (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES script_ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('queued', 'streaming', 'interrupted', 'done', 'aborted', 'error')),
  reply_to_id TEXT,
  error_name TEXT,
  context_json TEXT NOT NULL DEFAULT '{}',
  skills_json TEXT NOT NULL DEFAULT '[]',
  usage_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_ai_runs (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES script_ai_conversations(id) ON DELETE CASCADE,
  assistant_message_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'aborted', 'error', 'interrupted')),
  seq INTEGER NOT NULL DEFAULT 0 CHECK (seq >= 0),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  error_name TEXT
);

CREATE TABLE IF NOT EXISTS script_ai_compactions (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES script_ai_conversations(id) ON DELETE CASCADE,
  through_message_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  tokens_before INTEGER NOT NULL DEFAULT 0 CHECK (tokens_before >= 0),
  tokens_after INTEGER NOT NULL DEFAULT 0 CHECK (tokens_after >= 0),
  created_at TEXT NOT NULL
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
  decided_at TEXT,
  message_id TEXT REFERENCES script_ai_messages(id) ON DELETE SET NULL
);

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

export const INDEX_SQL = `
CREATE INDEX IF NOT EXISTS idx_script_scenes_script_order
  ON script_scenes(script_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_script_characters_script
  ON script_characters(script_id);

CREATE INDEX IF NOT EXISTS idx_script_character_relations_script
  ON script_character_relations(script_id);

CREATE INDEX IF NOT EXISTS idx_script_props_script
  ON script_props(script_id);

CREATE INDEX IF NOT EXISTS idx_script_storyboards_script_scene_order
  ON script_storyboards(script_id, scene_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_script_storyboards_scene
  ON script_storyboards(scene_id);

CREATE INDEX IF NOT EXISTS idx_script_ai_edits_script
  ON script_ai_edits(script_id);

CREATE INDEX IF NOT EXISTS idx_script_ai_edits_message
  ON script_ai_edits(message_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_skills_handle
  ON skills(lower(handle)) WHERE handle IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_script_ai_conversations_script
  ON script_ai_conversations(script_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_script_ai_messages_conversation
  ON script_ai_messages(conversation_id, created_at, id);

CREATE INDEX IF NOT EXISTS idx_script_ai_runs_conversation
  ON script_ai_runs(conversation_id, started_at);

CREATE INDEX IF NOT EXISTS idx_script_ai_runs_message
  ON script_ai_runs(assistant_message_id);

CREATE INDEX IF NOT EXISTS idx_script_ai_compactions_conversation
  ON script_ai_compactions(conversation_id, created_at);
`

export const V5_ADDED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['script_ai_edits', 'message_id', 'TEXT REFERENCES script_ai_messages(id) ON DELETE SET NULL'],
  ['skills', 'handle', 'TEXT'],
  ['skills', 'ai_exposed', 'INTEGER NOT NULL DEFAULT 0 CHECK (ai_exposed IN (0, 1))'],
  ['skills', 'ai_pinned', 'INTEGER NOT NULL DEFAULT 0 CHECK (ai_pinned IN (0, 1))'],
  ['skills', 'arguments_hint', `TEXT NOT NULL DEFAULT ''`],
  ['skills', 'invocation', `TEXT NOT NULL DEFAULT 'both' CHECK (invocation IN ('user', 'model', 'both'))`],
  ['skills', 'scope', `TEXT NOT NULL DEFAULT 'global'`],
]

export const V7_ADDED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['notes', 'pinned', 'INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1))'],
]

export const V8_ADDED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['scripts', 'deleted_at', 'TEXT'],
]

export const V9_ADDED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['script_characters', 'speech_style', `TEXT NOT NULL DEFAULT ''`],
  ['script_characters', 'image', `TEXT NOT NULL DEFAULT ''`],
]
