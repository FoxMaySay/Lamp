/**
 * AI-domain migration category: conversations, messages, runs, compactions and edit proposals.
 */

export const TABLES_SQL = `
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
`

export const INDEXES_SQL = `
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

CREATE INDEX IF NOT EXISTS idx_script_ai_edits_script
  ON script_ai_edits(script_id);

CREATE INDEX IF NOT EXISTS idx_script_ai_edits_message
  ON script_ai_edits(message_id);
`

export const RECONCILED_COLUMNS: ReadonlyArray<readonly [table: string, column: string, definition: string]> = [
  ['script_ai_edits', 'message_id', 'TEXT REFERENCES script_ai_messages(id) ON DELETE SET NULL'],
]
