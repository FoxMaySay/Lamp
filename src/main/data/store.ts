/**
 * Local JSON store: every script lives in one file under `userData`, loaded once per run.
 *
 * Mutations happen in memory and resolve after the file is rewritten, so an IPC caller learns about
 * a failed write. Writes are coalesced over a short window, serialized through one promise chain,
 * and land atomically (write `.tmp`, then rename), which keeps a crash from truncating the store.
 * Unreadable JSON is moved aside as `inksss-data.corrupt-<timestamp>.json` and the app starts empty.
 */

import type { ScriptBlock, ScriptKind } from '@shared/types'
import { existsSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { DomainError } from '../services/errors'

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

const DATA_FILE = 'inksss-data.json'
const STORE_VERSION = 1
const WRITE_DELAY_MS = 150

function emptyStore(): StoreFile {
  return { version: STORE_VERSION, scripts: [] }
}

function isStoreShape(value: unknown): value is StoreFile {
  if (!value || typeof value !== 'object') {
    return false
  }
  const candidate = value as Partial<StoreFile>
  return candidate.version === STORE_VERSION && Array.isArray(candidate.scripts)
}

function corruptStamp(): string {
  return new Date().toISOString().replace(/[:.]/gu, '-')
}

interface WriteWaiter {
  resolve: () => void
  reject: (cause: unknown) => void
}

export class LocalStore {
  private state: StoreFile | null = null
  private loading: Promise<StoreFile> | null = null
  private writing: Promise<void> = Promise.resolve()
  private timer: NodeJS.Timeout | null = null
  private dirty = false
  private waiters: WriteWaiter[] = []

  get filePath(): string {
    return join(app.getPath('userData'), DATA_FILE)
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
    const result = mutate(state)
    this.dirty = true
    await this.enqueueWrite()
    return result
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (!this.dirty) {
      await this.writing
      return
    }
    this.dirty = false
    const snapshot = JSON.stringify(await this.read(), null, 2)
    const task = this.writing.then(() => this.writeSnapshot(snapshot))
    this.writing = task.then(() => undefined, () => undefined)
    try {
      await task
    }
    catch (cause) {
      this.dirty = true
      throw new DomainError('STORE_WRITE_FAILED', {
        path: this.filePath,
        cause: describe(cause),
      })
    }
  }

  private async enqueueWrite(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.waiters.push({ resolve, reject })
      if (this.timer) {
        return
      }
      this.timer = setTimeout(() => {
        this.timer = null
        void this.flushScheduled()
      }, WRITE_DELAY_MS)
    })
  }

  private async flushScheduled(): Promise<void> {
    const waiters = this.waiters
    this.waiters = []
    try {
      await this.flush()
      for (const waiter of waiters) {
        waiter.resolve()
      }
    }
    catch (cause) {
      console.error('[store] 写入本地数据失败：', describe(cause))
      for (const waiter of waiters) {
        waiter.reject(cause)
      }
    }
  }

  private async load(): Promise<StoreFile> {
    const filePath = this.filePath
    if (!existsSync(filePath)) {
      this.state = emptyStore()
      return this.state
    }

    try {
      const raw = await readFile(filePath, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (!isStoreShape(parsed)) {
        throw new Error('数据文件结构不符合当前版本')
      }
      this.state = parsed
      return parsed
    }
    catch (cause) {
      this.state = emptyStore()
      const target = join(dirname(filePath), `inksss-data.corrupt-${corruptStamp()}.json`)
      try {
        await rename(filePath, target)
        console.error(`[store] 数据文件损坏，已改名备份到 ${target}：`, describe(cause))
      }
      catch (renameError) {
        console.error('[store] 数据文件损坏且备份失败，将以空仓启动：', describe(renameError))
      }
      return this.state
    }
  }

  private async writeSnapshot(snapshot: string): Promise<void> {
    const filePath = this.filePath
    const tempPath = `${filePath}.tmp`
    await writeFile(tempPath, snapshot, 'utf8')
    await rename(tempPath, filePath)
  }
}

function describe(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : String(cause)
}
