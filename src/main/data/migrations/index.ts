/**
 * SQLite migration aggregator: the schema is split by domain category instead of numbered versions.
 *
 * Categories are reconciled idempotently on open so pre-release databases keep working. Version 15
 * migrates the removed backlog status to todo before task rows are read. The upgrade also drops the
 * pre-release flat `todos` table and the removed creator profile table; cleanup runs once, before the
 * version is written back, because those tables no longer exist in the schema. Version 16 adds
 * task projects and the optional task-to-project relation. Version 17 adds project soft deletion so
 * restoring an archived task can restore the project that contained it. Version 18 adds the task
 * recurrence rule (none, daily, weekly, monthly) defaulting to none for existing rows. Version 19
 * adds the monthly recurrence anchor day, backfilled from each monthly task's due date.
 */

import * as settings from './settings'
import * as tasks from './tasks'

export const SCHEMA_VERSION = 19

const CATEGORIES = [
  settings,
  tasks,
]

export const SCHEMA_SQL = CATEGORIES.map(category => category.TABLES_SQL).join('\n')

export const INDEX_SQL = CATEGORIES
  .map(category => category.INDEXES_SQL)
  .filter(Boolean)
  .join('\n')

export const RECONCILED_COLUMNS = CATEGORIES.flatMap(category => category.RECONCILED_COLUMNS)

export const BACKLOG_STATUS_MIGRATION_SQL = tasks.BACKLOG_STATUS_MIGRATION_SQL
export const RECURRENCE_ANCHOR_MIGRATION_SQL = tasks.RECURRENCE_ANCHOR_MIGRATION_SQL

/**
 * Child tables first: with `foreign_keys = ON`, dropping a parent before its children can leave
 * the implicit row deletion fighting a constraint.
 */
const DROPPED_TABLES = [
  'script_ai_edits',
  'script_ai_messages',
  'script_ai_runs',
  'script_ai_compactions',
  'script_ai_conversations',
  'script_storyboards',
  'script_scenes',
  'script_character_relations',
  'script_characters',
  'script_locations',
  'script_props',
  'script_worldviews',
  'script_outlines',
  'scripts',
  'skills',
  'app_profile',
  'todos',
]

export const DROP_LEGACY_TABLES_SQL = DROPPED_TABLES
  .map(table => `DROP TABLE IF EXISTS ${table};`)
  .join('\n')
