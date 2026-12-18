/**
 * Local SQLite store: every script lives in one database under `userData`, loaded once per run.
 *
 * Each mutation runs in memory and is then persisted as one immediate transaction, so a failed
 * write restores the previous snapshot and the IPC caller learns about it. The database uses
 * `node:sqlite` (bundled with Electron's Node), which needs no native rebuild on macOS or Windows.
 * An unreadable database is moved aside as `*.corrupt-<timestamp>` and the app starts empty.
 */

import type { ScriptBlock, ScriptKind } from '@shared/types'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isScriptKind } from '@shared/types'
import { app } from 'electron'
import { DomainError } from '../services/errors'
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema'

export interface ScriptSceneRecord {
  id: string
  title: string
  location: string
  sortOrder: number
  blocks: ScriptBlock[]
  content: string
  contentChars: number
  createdAt: string
  updatedAt: string
}

export interface ScriptCharacterRecord {
  id: string
  name: string
  description: string
  createdAt: string
  updatedAt: string
}

export interface ScriptPropRecord {
  id: string
  name: string
  description: string
  createdAt: string
  updatedAt: string
}

export interface ScriptStoryboardRecord {
  id: string
  sceneId: string
  title: string
  description: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface ScriptOutlineRecord {
  content: string
  contentChars: number
  updatedAt: string
}

export interface ScriptRecord {
  id: string
  name: string
  kind: ScriptKind
  isStarred: boolean
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  outline: ScriptOutlineRecord | null
  characters: ScriptCharacterRecord[]
  props: ScriptPropRecord[]
  storyboards: ScriptStoryboardRecord[]
  scenes: ScriptSceneRecord[]
}

export interface StoreFile {
  version: 1
  scripts: ScriptRecord[]
}

const DB_FILE = 'inksss.db'

function corruptStamp(): string {
  return new Date().toISOString().replace(/[:.]/gu, '-')
}

function describe(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : String(cause)
}

function text(row: Record<string, unknown>, column: string): string {
  const value = row[column]
  if (typeof value !== 'string') {
    throw new TypeError(`SQLite 字段 ${column} 类型异常`)
  }
  return value
}

function nullableText(row: Record<string, unknown>, column: string): string | null {
  const value = row[column]
  if (value === null) {
    return null
  }
  if (typeof value !== 'string') {
    throw new TypeError(`SQLite 字段 ${column} 类型异常`)
  }
  return value
}

function integer(row: Record<string, unknown>, column: string): number {
  const value = row[column]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`SQLite 字段 ${column} 类型异常`)
  }
  return value
}

function parseBlocks(raw: string): ScriptBlock[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed as ScriptBlock[]
      : []
  }
  catch {
    return []
  }
}

function backupDatabase(filePath: string): void {
  const stamp = corruptStamp()
  for (const suffix of ['', '-wal', '-shm']) {
    const source = `${filePath}${suffix}`
    if (!existsSync(source)) {
      continue
    }
    try {
      renameSync(source, `${source}.corrupt-${stamp}`)
    }
    catch (cause) {
      console.error(`[store] 备份损坏的数据库文件失败 ${source}：`, describe(cause))
    }
  }
}

export class LocalStore {
  private state: StoreFile | null = null
  private loading: Promise<StoreFile> | null = null
  private db: DatabaseSync | null = null

  get filePath(): string {
    return join(app.getPath('userData'), DB_FILE)
  }

  async read(): Promise<StoreFile> {
    if (this.state) {
      return this.state
    }
    this.loading ??= this.load()
    return this.loading
  }

  async update<T>(mutate: (state: StoreFile) => T): Promise<T> {
    const state = await this.read()
    const snapshot = structuredClone(state)
    let result: T
    try {
      result = mutate(state)
    }
    catch (cause) {
      this.state = snapshot
      throw cause
    }
    try {
      writeGraph(this.requireDb(), state)
    }
    catch (cause) {
      this.state = snapshot
      throw new DomainError('STORE_WRITE_FAILED', {
        path: this.filePath,
        cause: describe(cause),
      })
    }
    return result
  }

  async flush(): Promise<void> {
    this.close()
  }

  close(): void {
    if (!this.db) {
      return
    }
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      this.db.close()
    }
    catch (cause) {
      console.error('[store] 关闭数据库失败：', describe(cause))
    }
    this.db = null
    this.state = null
    this.loading = null
  }

  private requireDb(): DatabaseSync {
    if (!this.db) {
      throw new Error('数据库尚未打开')
    }
    return this.db
  }

  private async load(): Promise<StoreFile> {
    const db = this.initialize()
    this.db = db
    const state = readGraph(db)
    this.state = state
    return state
  }

  private initialize(): DatabaseSync {
    const filePath = this.filePath
    try {
      return this.openAt(filePath)
    }
    catch (cause) {
      console.error('[store] 数据库无法打开，备份后重建：', describe(cause))
      backupDatabase(filePath)
      return this.openAt(filePath)
    }
  }

  private openAt(filePath: string): DatabaseSync {
    mkdirSync(dirname(filePath), { recursive: true })
    const db = new DatabaseSync(filePath)
    try {
      db.exec('PRAGMA journal_mode = WAL')
      db.exec('PRAGMA synchronous = NORMAL')
      db.exec('PRAGMA foreign_keys = ON')
      db.exec('PRAGMA busy_timeout = 5000')
      db.exec(SCHEMA_SQL)
      const version = integer(db.prepare('PRAGMA user_version').get() ?? {}, 'user_version')
      if (version > SCHEMA_VERSION) {
        throw new Error(`数据库版本 ${version} 高于当前应用支持的 ${SCHEMA_VERSION}`)
      }
      if (version < SCHEMA_VERSION) {
        db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      }
      return db
    }
    catch (cause) {
      try {
        db.close()
      }
      catch (closeCause) {
        console.error('[store] 关闭数据库失败：', describe(closeCause))
      }
      throw cause
    }
  }
}

function readGraph(db: DatabaseSync): StoreFile {
  const scripts = new Map<string, ScriptRecord>()

  const scriptRows = db.prepare(`
    SELECT id, name, kind, is_starred, archived_at, created_at, updated_at
    FROM scripts
    ORDER BY created_at ASC, id ASC
  `).all()
  for (const row of scriptRows) {
    const kind = text(row, 'kind')
    if (!isScriptKind(kind)) {
      throw new Error(`未知的剧本类型：${kind}`)
    }
    const script: ScriptRecord = {
      id: text(row, 'id'),
      name: text(row, 'name'),
      kind,
      isStarred: integer(row, 'is_starred') === 1,
      archivedAt: nullableText(row, 'archived_at'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
      outline: null,
      characters: [],
      props: [],
      storyboards: [],
      scenes: [],
    }
    scripts.set(script.id, script)
  }

  const outlineRows = db.prepare(`
    SELECT script_id, content, content_chars, updated_at
    FROM script_outlines
  `).all()
  for (const row of outlineRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    script.outline = {
      content: text(row, 'content'),
      contentChars: integer(row, 'content_chars'),
      updatedAt: text(row, 'updated_at'),
    }
  }

  const sceneRows = db.prepare(`
    SELECT id, script_id, title, location, sort_order, blocks_json, content, content_chars, created_at, updated_at
    FROM script_scenes
    ORDER BY script_id ASC, sort_order ASC, id ASC
  `).all()
  for (const row of sceneRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    const blocks = parseBlocks(text(row, 'blocks_json'))
    script.scenes.push({
      id: text(row, 'id'),
      title: text(row, 'title'),
      location: text(row, 'location'),
      sortOrder: integer(row, 'sort_order'),
      blocks,
      content: text(row, 'content'),
      contentChars: integer(row, 'content_chars'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
    })
  }

  const characterRows = db.prepare(`
    SELECT id, script_id, name, description, created_at, updated_at
    FROM script_characters
    ORDER BY script_id ASC, created_at ASC, id ASC
  `).all()
  for (const row of characterRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    script.characters.push({
      id: text(row, 'id'),
      name: text(row, 'name'),
      description: text(row, 'description'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
    })
  }

  const propRows = db.prepare(`
    SELECT id, script_id, name, description, created_at, updated_at
    FROM script_props
    ORDER BY script_id ASC, created_at ASC, id ASC
  `).all()
  for (const row of propRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    script.props.push({
      id: text(row, 'id'),
      name: text(row, 'name'),
      description: text(row, 'description'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
    })
  }

  const storyboardRows = db.prepare(`
    SELECT id, script_id, scene_id, title, description, sort_order, created_at, updated_at
    FROM script_storyboards
    ORDER BY script_id ASC, sort_order ASC, id ASC
  `).all()
  for (const row of storyboardRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    script.storyboards.push({
      id: text(row, 'id'),
      sceneId: text(row, 'scene_id'),
      title: text(row, 'title'),
      description: text(row, 'description'),
      sortOrder: integer(row, 'sort_order'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
    })
  }

  return {
    version: 1,
    scripts: [
      ...scripts.values(),
    ],
  }
}

function writeGraph(db: DatabaseSync, state: StoreFile): void {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`
      DELETE FROM script_storyboards;
      DELETE FROM script_scenes;
      DELETE FROM script_characters;
      DELETE FROM script_props;
      DELETE FROM script_outlines;
      DELETE FROM scripts;
    `)

    const insertScript = db.prepare(`
      INSERT INTO scripts (id, name, kind, is_starred, archived_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    const insertOutline = db.prepare(`
      INSERT INTO script_outlines (script_id, content, content_chars, updated_at)
      VALUES (?, ?, ?, ?)
    `)
    const insertScene = db.prepare(`
      INSERT INTO script_scenes (
        id, script_id, title, location, sort_order, blocks_json, content, content_chars, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertCharacter = db.prepare(`
      INSERT INTO script_characters (id, script_id, name, description, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const insertProp = db.prepare(`
      INSERT INTO script_props (id, script_id, name, description, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const insertStoryboard = db.prepare(`
      INSERT INTO script_storyboards (
        id, script_id, scene_id, title, description, sort_order, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const script of state.scripts) {
      insertScript.run(
        script.id,
        script.name,
        script.kind,
        script.isStarred ? 1 : 0,
        script.archivedAt,
        script.createdAt,
        script.updatedAt,
      )
      if (script.outline) {
        insertOutline.run(
          script.id,
          script.outline.content,
          script.outline.contentChars,
          script.outline.updatedAt,
        )
      }
      for (const scene of script.scenes) {
        insertScene.run(
          scene.id,
          script.id,
          scene.title,
          scene.location,
          scene.sortOrder,
          JSON.stringify(scene.blocks),
          scene.content,
          scene.contentChars,
          scene.createdAt,
          scene.updatedAt,
        )
      }
      for (const character of script.characters) {
        insertCharacter.run(
          character.id,
          script.id,
          character.name,
          character.description,
          character.createdAt,
          character.updatedAt,
        )
      }
      for (const prop of script.props) {
        insertProp.run(
          prop.id,
          script.id,
          prop.name,
          prop.description,
          prop.createdAt,
          prop.updatedAt,
        )
      }
      for (const storyboard of script.storyboards) {
        insertStoryboard.run(
          storyboard.id,
          script.id,
          storyboard.sceneId,
          storyboard.title,
          storyboard.description,
          storyboard.sortOrder,
          storyboard.createdAt,
          storyboard.updatedAt,
        )
      }
    }

    db.exec('COMMIT')
  }
  catch (cause) {
    try {
      db.exec('ROLLBACK')
    }
    catch (rollbackCause) {
      console.error('[store] 回滚事务失败：', describe(rollbackCause))
    }
    throw cause
  }
}
