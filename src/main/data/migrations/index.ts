/**
 * SQLite migration aggregator: schema statements are split by domain category instead of numbered versions.
 *
 * The project has not shipped yet, so adding a table or column means editing the matching category
 * file rather than appending a new versioned migration. Columns listed by categories are reconciled
 * idempotently on open so earlier pre-release local databases keep working.
 */

import * as ai from './ai'
import * as characters from './characters'
import * as script from './script'
import * as settings from './settings'
import * as skills from './skills'

export const SCHEMA_VERSION = 10

const CATEGORIES = [
  script,
  characters,
  ai,
  skills,
  settings,
]

export const SCHEMA_SQL = CATEGORIES.map(category => category.TABLES_SQL).join('\n')

export const INDEX_SQL = CATEGORIES
  .map(category => category.INDEXES_SQL)
  .filter(Boolean)
  .join('\n')

export const RECONCILED_COLUMNS = CATEGORIES.flatMap(category => category.RECONCILED_COLUMNS)
