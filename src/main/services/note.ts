/**
 * Inspiration notes: free-form text cards stored pinned first then newest, each with a persisted card height.
 *
 * Notes keep their line breaks: CRLF is unified and control characters other than tab/newline are
 * dropped. The length limit counts code points, so an emoji costs one character.
 */

import type { NoteCreateInput, NoteDto, NoteUpdateInput } from '@shared/types'
import type { LocalStore, NoteRecord } from '../data/store'
import {
  NOTE_CONTENT_MAX_LENGTH,
  NOTE_HEIGHT_DEFAULT,
  NOTE_HEIGHT_MAX,
  NOTE_HEIGHT_MIN,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { uuid7 } from '@shared/utils/uuid7'
import { DomainError } from './errors'

const CONTROL_PATTERN = /[\p{Cc}\p{Cf}\p{Cs}]/gu

function normalizeNoteContent(raw: string): string {
  return raw
    .replace(/\r\n?/gu, '\n')
    .replace(CONTROL_PATTERN, char => (char === '\n' || char === '\t'
      ? char
      : ''))
    .trim()
}

function assertNoteContent(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new DomainError('INVALID_NOTE_INPUT', { resource: 'note', field: 'content' })
  }
  const content = normalizeNoteContent(raw)
  if ([
    ...content,
  ].length > NOTE_CONTENT_MAX_LENGTH) {
    throw new DomainError('INVALID_NOTE_INPUT', {
      resource: 'note',
      field: 'content',
      max: NOTE_CONTENT_MAX_LENGTH,
    })
  }
  return content
}

function assertNoteHeight(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < NOTE_HEIGHT_MIN || raw > NOTE_HEIGHT_MAX) {
    throw new DomainError('INVALID_NOTE_INPUT', { resource: 'note', field: 'height' })
  }
  return raw
}

function toDto(record: NoteRecord): NoteDto {
  return {
    id: record.id,
    content: record.content,
    height: record.height,
    pinned: record.pinned,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function sortNotes(notes: NoteRecord[]): void {
  notes.sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned
        ? -1
        : 1
    }
    if (a.createdAt !== b.createdAt) {
      return a.createdAt < b.createdAt
        ? 1
        : -1
    }
    return a.id < b.id
      ? 1
      : -1
  })
}

export async function listNotes(store: LocalStore): Promise<NoteDto[]> {
  const state = await store.read()
  return state.notes.map(toDto)
}

export async function createNote(store: LocalStore, input: NoteCreateInput): Promise<NoteDto> {
  const content = input.content === undefined
    ? ''
    : assertNoteContent(input.content)
  const height = input.height === undefined
    ? NOTE_HEIGHT_DEFAULT
    : assertNoteHeight(input.height)

  return store.update((state) => {
    const now = nowIso()
    const record: NoteRecord = {
      id: uuid7(),
      content,
      height,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    }
    state.notes.push(record)
    sortNotes(state.notes)
    return toDto(record)
  }, ['notes'])
}

export async function updateNote(
  store: LocalStore,
  noteId: string,
  input: NoteUpdateInput,
): Promise<NoteDto> {
  const content = input.content === undefined
    ? undefined
    : assertNoteContent(input.content)
  const height = input.height === undefined
    ? undefined
    : assertNoteHeight(input.height)
  if (input.pinned !== undefined && typeof input.pinned !== 'boolean') {
    throw new DomainError('INVALID_NOTE_INPUT', { resource: 'note', field: 'pinned' })
  }
  const pinned = input.pinned

  return store.update((state) => {
    const note = state.notes.find(item => item.id === noteId)
    if (!note) {
      throw new DomainError('NOTE_NOT_FOUND', { noteId })
    }
    if (content !== undefined) {
      note.content = content
    }
    if (height !== undefined) {
      note.height = height
    }
    if (pinned !== undefined) {
      note.pinned = pinned
    }
    note.updatedAt = nowIso()
    sortNotes(state.notes)
    return toDto(note)
  }, ['notes'])
}

export async function deleteNote(store: LocalStore, noteId: string): Promise<null> {
  await store.update((state) => {
    const index = state.notes.findIndex(item => item.id === noteId)
    if (index === -1) {
      throw new DomainError('NOTE_NOT_FOUND', { noteId })
    }
    state.notes.splice(index, 1)
  }, ['notes'])
  return null
}
