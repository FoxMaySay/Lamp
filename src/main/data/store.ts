/**
 * Local SQLite store: every script lives in one database under `userData`, loaded once per run.
 *
 * Each mutation runs in memory and is then persisted as one immediate transaction, so a failed
 * write restores the previous snapshot and the IPC caller learns about it. The database uses
 * `node:sqlite` (bundled with Electron's Node), which needs no native rebuild on macOS or Windows.
 * An unreadable database is moved aside as `*.corrupt-<timestamp>` and the app starts empty.
 */

import type {
  AppLocale,
  ProfileGenre,
  ScriptAiEditStatus,
  ScriptAiProposalMode,
  ScriptBlock,
  ScriptCoverDto,
  ScriptKind,
  SkillCategory,
  SkillInvocation,
  SkillSource,
} from '@shared/types'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { CORE_SKILL_SEEDS, getDefaultAiSkillSeeds } from '@shared/skills/catalog'
import { isAppLocale, isScriptCoverDto, isScriptKind } from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { deriveSkillHandle, uniqueSkillHandle } from '@shared/utils/skill-handle'
import { app } from 'electron'
import { DomainError } from '../services/errors'
import { INDEX_SQL, RECONCILED_COLUMNS, SCHEMA_SQL, SCHEMA_VERSION } from './migrations'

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
  speechStyle: string
  image: string
  createdAt: string
  updatedAt: string
}

export interface ScriptCharacterRelationRecord {
  id: string
  scriptId: string
  fromCharacterId: string
  toCharacterId: string
  relation: string
  note: string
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

export interface ScriptLocationRecord {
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

export interface ScriptWorldviewRecord {
  content: string
  contentChars: number
  updatedAt: string
}

export interface NoteRecord {
  id: string
  content: string
  height: number
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export interface ScriptRecord {
  id: string
  name: string
  kind: ScriptKind
  isStarred: boolean
  archivedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
  cover: ScriptCoverDto | null
  outline: ScriptOutlineRecord | null
  worldview: ScriptWorldviewRecord | null
  characters: ScriptCharacterRecord[]
  relations: ScriptCharacterRelationRecord[]
  locations: ScriptLocationRecord[]
  props: ScriptPropRecord[]
  storyboards: ScriptStoryboardRecord[]
  scenes: ScriptSceneRecord[]
}

export interface ProfileRecord {
  nickname: string
  signature: string
  genre: ProfileGenre
  avatar: string
  updatedAt: string | null
}

export interface SkillRecord {
  id: string
  name: string
  description: string
  category: SkillCategory
  content: string
  enabled: boolean
  source: SkillSource
  isCore: boolean
  contentHash: string
  handle: string
  aiExposed: boolean
  aiPinned: boolean
  argumentsHint: string
  invocation: SkillInvocation
  scope: string
  createdAt: string
  updatedAt: string
}

export interface ScriptAiEditRecord {
  id: string
  scriptId: string
  sceneId: string
  messageId: string | null
  status: ScriptAiEditStatus
  mode: ScriptAiProposalMode
  baseRevision: string
  targetBlockIds: string[]
  blocks: ScriptBlock[]
  beforeBlocks: ScriptBlock[]
  beforeRevision: string
  afterRevision: string
  createdAt: string
  updatedAt: string
  decidedAt: string | null
}

export interface StoreFile {
  version: 1
  scripts: ScriptRecord[]
  profile: ProfileRecord | null
  preferences: Record<string, string>
  skills: SkillRecord[]
  aiEdits: ScriptAiEditRecord[]
  notes: NoteRecord[]
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function createCoreSkillRecords(): SkillRecord[] {
  const now = nowIso()
  return CORE_SKILL_SEEDS.map(seed => ({
    id: `catalog:${seed.catalogId}`,
    name: seed.name,
    description: seed.description,
    category: seed.category,
    content: seed.content,
    enabled: true,
    source: 'builtin' as const,
    isCore: seed.isCore,
    contentHash: sha256Hex(seed.content),
    handle: seed.catalogId,
    aiExposed: false,
    aiPinned: false,
    argumentsHint: '',
    invocation: 'both' as const,
    scope: 'global',
    createdAt: now,
    updatedAt: now,
  }))
}

function backfillSkillHandles(state: StoreFile): boolean {
  const usedHandles = new Set(state.skills.filter(skill => skill.handle).map(skill => skill.handle.toLowerCase()))
  let dirty = false
  for (const skill of state.skills) {
    if (skill.handle)
      continue
    const fallback = skill.id.startsWith('catalog:')
      ? skill.id.slice('catalog:'.length)
      : skill.id
    skill.handle = uniqueSkillHandle(deriveSkillHandle(skill.name, fallback), usedHandles)
    dirty = true
  }
  return dirty
}

function createDefaultAiSkillRecords(locale: AppLocale, existing: SkillRecord[], usedHandles: Set<string>): SkillRecord[] {
  const now = nowIso()
  const records: SkillRecord[] = []
  for (const seed of getDefaultAiSkillSeeds(locale)) {
    if (existing.some(skill => skill.id === seed.id))
      continue
    if (existing.some(skill => skill.name.toLowerCase() === seed.name.toLowerCase()))
      continue
    if (usedHandles.has(seed.handle.toLowerCase()))
      continue
    usedHandles.add(seed.handle.toLowerCase())
    records.push({
      id: seed.id,
      name: seed.name,
      description: seed.description,
      category: seed.category,
      content: seed.content,
      enabled: true,
      source: 'created',
      isCore: false,
      contentHash: sha256Hex(seed.content),
      handle: seed.handle,
      aiExposed: seed.aiExposed,
      aiPinned: seed.aiPinned,
      argumentsHint: seed.argumentsHint,
      invocation: seed.invocation,
      scope: 'global',
      createdAt: now,
      updatedAt: now,
    })
  }
  return records
}

function seedDefaultAiSkills(state: StoreFile): boolean {
  if (state.preferences['skills.aiDefaultsSeeded'] === '1')
    return false
  const storedLocale = state.preferences['app.locale']
  const locale = isAppLocale(storedLocale)
    ? storedLocale
    : (app.getLocale().toLowerCase().startsWith('zh')
        ? 'zh'
        : 'en')
  const usedHandles = new Set(state.skills.filter(skill => skill.handle).map(skill => skill.handle.toLowerCase()))
  state.skills.push(...createDefaultAiSkillRecords(locale, state.skills, usedHandles))
  state.preferences['skills.aiDefaultsSeeded'] = '1'
  return true
}

function ensureSkillDefaults(state: StoreFile): boolean {
  const handlesChanged = backfillSkillHandles(state)
  const seeded = seedDefaultAiSkills(state)
  return handlesChanged || seeded
}

const DB_FILE = 'lamp.db'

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

function parseCover(raw: string | null): ScriptCoverDto | null {
  if (raw === null) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return isScriptCoverDto(parsed)
      ? {
          title: parsed.title,
          role: parsed.role,
          author: parsed.author,
          date: parsed.date,
          contact: parsed.contact,
          draft: parsed.draft,
        }
      : null
  }
  catch {
    return null
  }
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  }
  catch {
    return []
  }
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all()
  if (rows.some(row => text(row, 'name') === column))
    return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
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

  /**
   * Writes a single preference row without rewriting the rest of the graph, for frequent callers
   * such as window bounds persistence.
   */
  async setPreference(key: string, value: string): Promise<void> {
    const state = await this.read()
    const previous = state.preferences[key]
    if (previous === value) {
      return
    }
    const db = this.requireDb()
    state.preferences[key] = value
    try {
      db.prepare(`
        INSERT INTO app_preferences (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(key, value)
    }
    catch (cause) {
      if (previous === undefined) {
        delete state.preferences[key]
      }
      else {
        state.preferences[key] = previous
      }
      throw new DomainError('STORE_WRITE_FAILED', {
        path: this.filePath,
        cause: describe(cause),
      })
    }
  }

  async flush(): Promise<void> {
    this.close()
  }

  async database(): Promise<DatabaseSync> {
    await this.read()
    return this.requireDb()
  }

  async compact(): Promise<void> {
    await this.read()
    const db = this.requireDb()
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    db.exec('VACUUM')
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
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
    let dirty = false
    if (state.skills.length === 0 && state.preferences['store.coreSkillsSeeded'] !== '1') {
      state.skills.push(...createCoreSkillRecords())
      state.preferences['store.coreSkillsSeeded'] = '1'
      dirty = true
    }
    dirty = ensureSkillDefaults(state) || dirty
    if (dirty)
      writeGraph(db, state)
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
      for (const [table, column, definition] of RECONCILED_COLUMNS)
        ensureColumn(db, table, column, definition)
      if (version < SCHEMA_VERSION) {
        db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      }
      db.exec(INDEX_SQL)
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
    SELECT id, name, kind, is_starred, archived_at, deleted_at, created_at, updated_at, cover_json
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
      deletedAt: nullableText(row, 'deleted_at'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
      cover: parseCover(nullableText(row, 'cover_json')),
      outline: null,
      worldview: null,
      characters: [],
      relations: [],
      locations: [],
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

  const worldviewRows = db.prepare(`
    SELECT script_id, content, content_chars, updated_at
    FROM script_worldviews
  `).all()
  for (const row of worldviewRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    script.worldview = {
      content: text(row, 'content'),
      contentChars: integer(row, 'content_chars'),
      updatedAt: text(row, 'updated_at'),
    }
  }

  const locationRows = db.prepare(`
    SELECT id, script_id, name, description, created_at, updated_at
    FROM script_locations
    ORDER BY script_id ASC, created_at ASC, id ASC
  `).all()
  for (const row of locationRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    script.locations.push({
      id: text(row, 'id'),
      name: text(row, 'name'),
      description: text(row, 'description'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
    })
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
    SELECT id, script_id, name, description, speech_style, image, created_at, updated_at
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
      speechStyle: text(row, 'speech_style'),
      image: text(row, 'image'),
      createdAt: text(row, 'created_at'),
      updatedAt: text(row, 'updated_at'),
    })
  }

  const relationRows = db.prepare(`
    SELECT id, script_id, from_character_id, to_character_id, relation, note, created_at, updated_at
    FROM script_character_relations
    ORDER BY script_id ASC, created_at ASC, id ASC
  `).all()
  for (const row of relationRows) {
    const script = scripts.get(text(row, 'script_id'))
    if (!script) {
      continue
    }
    script.relations.push({
      id: text(row, 'id'),
      scriptId: text(row, 'script_id'),
      fromCharacterId: text(row, 'from_character_id'),
      toCharacterId: text(row, 'to_character_id'),
      relation: text(row, 'relation'),
      note: text(row, 'note'),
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

  const profileRow = db.prepare(`
    SELECT nickname, signature, genre, avatar, updated_at
    FROM app_profile
    WHERE id = 1
  `).get()
  const profile: ProfileRecord | null = profileRow
    ? {
        nickname: text(profileRow, 'nickname'),
        signature: text(profileRow, 'signature'),
        genre: text(profileRow, 'genre') as ProfileGenre,
        avatar: text(profileRow, 'avatar'),
        updatedAt: nullableText(profileRow, 'updated_at'),
      }
    : null

  const preferences: Record<string, string> = {}
  const preferenceRows = db.prepare('SELECT key, value FROM app_preferences').all()
  for (const row of preferenceRows) {
    preferences[text(row, 'key')] = text(row, 'value')
  }

  const skills: SkillRecord[] = db.prepare(`
    SELECT id, name, description, category, content, enabled, source, is_core, content_hash,
      handle, ai_exposed, ai_pinned, arguments_hint, invocation, scope, created_at, updated_at
    FROM skills
    ORDER BY is_core DESC, created_at ASC, id ASC
  `).all().map(row => ({
    id: text(row, 'id'),
    name: text(row, 'name'),
    description: text(row, 'description'),
    category: text(row, 'category') as SkillCategory,
    content: text(row, 'content'),
    enabled: integer(row, 'enabled') === 1,
    source: text(row, 'source') as SkillSource,
    isCore: integer(row, 'is_core') === 1,
    contentHash: text(row, 'content_hash'),
    handle: typeof row.handle === 'string'
      ? row.handle
      : '',
    aiExposed: integer(row, 'ai_exposed') === 1,
    aiPinned: integer(row, 'ai_pinned') === 1,
    argumentsHint: typeof row.arguments_hint === 'string'
      ? row.arguments_hint
      : '',
    invocation: (typeof row.invocation === 'string' && (row.invocation === 'user' || row.invocation === 'model' || row.invocation === 'both'))
      ? row.invocation
      : 'both',
    scope: typeof row.scope === 'string' && row.scope !== ''
      ? row.scope
      : 'global',
    createdAt: text(row, 'created_at'),
    updatedAt: text(row, 'updated_at'),
  }))

  const aiEditRows = db.prepare(`
    SELECT id, script_id, scene_id, message_id, status, mode, base_revision, target_block_ids_json, blocks_json,
      before_blocks_json, before_revision, after_revision, created_at, updated_at, decided_at
    FROM script_ai_edits
    ORDER BY created_at ASC, id ASC
  `).all()
  const aiEdits: ScriptAiEditRecord[] = aiEditRows.map(row => ({
    id: text(row, 'id'),
    scriptId: text(row, 'script_id'),
    sceneId: text(row, 'scene_id'),
    messageId: nullableText(row, 'message_id'),
    status: text(row, 'status') as ScriptAiEditStatus,
    mode: text(row, 'mode') as ScriptAiProposalMode,
    baseRevision: text(row, 'base_revision'),
    targetBlockIds: parseStringArray(text(row, 'target_block_ids_json')),
    blocks: parseBlocks(text(row, 'blocks_json')),
    beforeBlocks: parseBlocks(text(row, 'before_blocks_json')),
    beforeRevision: text(row, 'before_revision'),
    afterRevision: text(row, 'after_revision'),
    createdAt: text(row, 'created_at'),
    updatedAt: text(row, 'updated_at'),
    decidedAt: nullableText(row, 'decided_at'),
  }))

  const notes: NoteRecord[] = db.prepare(`
    SELECT id, content, height, pinned, created_at, updated_at
    FROM notes
    ORDER BY pinned DESC, created_at DESC, id DESC
  `).all().map(row => ({
    id: text(row, 'id'),
    content: text(row, 'content'),
    height: integer(row, 'height'),
    pinned: integer(row, 'pinned') === 1,
    createdAt: text(row, 'created_at'),
    updatedAt: text(row, 'updated_at'),
  }))

  return {
    version: 1,
    scripts: [
      ...scripts.values(),
    ],
    profile,
    preferences,
    skills,
    aiEdits,
    notes,
  }
}

function writeGraph(db: DatabaseSync, state: StoreFile): void {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`
      DELETE FROM script_ai_edits;
      DELETE FROM script_storyboards;
      DELETE FROM script_scenes;
      DELETE FROM script_character_relations;
      DELETE FROM script_characters;
      DELETE FROM script_locations;
      DELETE FROM script_props;
      DELETE FROM script_worldviews;
      DELETE FROM script_outlines;
      DELETE FROM skills;
      DELETE FROM app_profile;
      DELETE FROM app_preferences;
      DELETE FROM notes;
    `)
    if (state.scripts.length === 0) {
      db.exec('DELETE FROM scripts')
    }
    else {
      const placeholders = state.scripts.map(() => '?').join(', ')
      db.prepare(`DELETE FROM scripts WHERE id NOT IN (${placeholders})`)
        .run(...state.scripts.map(script => script.id))
    }

    const insertScript = db.prepare(`
      INSERT INTO scripts (
        id, name, kind, is_starred, archived_at, deleted_at, created_at, updated_at, cover_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        kind = excluded.kind,
        is_starred = excluded.is_starred,
        archived_at = excluded.archived_at,
        deleted_at = excluded.deleted_at,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        cover_json = excluded.cover_json
    `)
    const insertOutline = db.prepare(`
      INSERT INTO script_outlines (script_id, content, content_chars, updated_at)
      VALUES (?, ?, ?, ?)
    `)
    const insertWorldview = db.prepare(`
      INSERT INTO script_worldviews (script_id, content, content_chars, updated_at)
      VALUES (?, ?, ?, ?)
    `)
    const insertLocation = db.prepare(`
      INSERT INTO script_locations (id, script_id, name, description, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const insertScene = db.prepare(`
      INSERT INTO script_scenes (
        id, script_id, title, location, sort_order, blocks_json, content, content_chars, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertCharacter = db.prepare(`
      INSERT INTO script_characters (id, script_id, name, description, speech_style, image, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertRelation = db.prepare(`
      INSERT INTO script_character_relations (
        id, script_id, from_character_id, to_character_id, relation, note, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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
        script.deletedAt,
        script.createdAt,
        script.updatedAt,
        script.cover
          ? JSON.stringify(script.cover)
          : null,
      )
      if (script.outline) {
        insertOutline.run(
          script.id,
          script.outline.content,
          script.outline.contentChars,
          script.outline.updatedAt,
        )
      }
      if (script.worldview) {
        insertWorldview.run(
          script.id,
          script.worldview.content,
          script.worldview.contentChars,
          script.worldview.updatedAt,
        )
      }
      for (const location of script.locations) {
        insertLocation.run(
          location.id,
          script.id,
          location.name,
          location.description,
          location.createdAt,
          location.updatedAt,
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
          character.speechStyle,
          character.image,
          character.createdAt,
          character.updatedAt,
        )
      }
      for (const relation of script.relations) {
        insertRelation.run(
          relation.id,
          script.id,
          relation.fromCharacterId,
          relation.toCharacterId,
          relation.relation,
          relation.note,
          relation.createdAt,
          relation.updatedAt,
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

    const insertAiEdit = db.prepare(`
      INSERT INTO script_ai_edits (
        id, script_id, scene_id, message_id, status, mode, base_revision, target_block_ids_json, blocks_json,
        before_blocks_json, before_revision, after_revision, created_at, updated_at, decided_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    for (const edit of state.aiEdits) {
      insertAiEdit.run(
        edit.id,
        edit.scriptId,
        edit.sceneId,
        edit.messageId,
        edit.status,
        edit.mode,
        edit.baseRevision,
        JSON.stringify(edit.targetBlockIds),
        JSON.stringify(edit.blocks),
        JSON.stringify(edit.beforeBlocks),
        edit.beforeRevision,
        edit.afterRevision,
        edit.createdAt,
        edit.updatedAt,
        edit.decidedAt,
      )
    }

    const insertPreference = db.prepare('INSERT INTO app_preferences (key, value) VALUES (?, ?)')
    const insertProfile = db.prepare(`
      INSERT INTO app_profile (id, nickname, signature, genre, avatar, updated_at)
      VALUES (1, ?, ?, ?, ?, ?)
    `)
    const insertSkill = db.prepare(`
      INSERT INTO skills (
        id, name, description, category, content, enabled, source, is_core, content_hash,
        handle, ai_exposed, ai_pinned, arguments_hint, invocation, scope, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    for (const [key, value] of Object.entries(state.preferences)) {
      insertPreference.run(key, value)
    }
    if (state.profile) {
      insertProfile.run(
        state.profile.nickname,
        state.profile.signature,
        state.profile.genre,
        state.profile.avatar,
        state.profile.updatedAt,
      )
    }
    for (const skill of state.skills) {
      insertSkill.run(
        skill.id,
        skill.name,
        skill.description,
        skill.category,
        skill.content,
        skill.enabled ? 1 : 0,
        skill.source,
        skill.isCore ? 1 : 0,
        skill.contentHash,
        skill.handle,
        skill.aiExposed ? 1 : 0,
        skill.aiPinned ? 1 : 0,
        skill.argumentsHint,
        skill.invocation,
        skill.scope,
        skill.createdAt,
        skill.updatedAt,
      )
    }
    const insertNote = db.prepare(`
      INSERT INTO notes (id, content, height, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    for (const note of state.notes) {
      insertNote.run(
        note.id,
        note.content,
        note.height,
        note.pinned ? 1 : 0,
        note.createdAt,
        note.updatedAt,
      )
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
