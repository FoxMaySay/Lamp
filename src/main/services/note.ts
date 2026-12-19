/**
 * Inspiration notes: free-form text cards stored newest first, each with a persisted card height.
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
import { assertScriptBody } from './validation'

function toDto(record: NoteRecord): NoteDto {
  return {
    id: record.id,
    content: record.content,
    height: record.height,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function assertNoteContent(raw: unknown): string {
  return assertScriptBody(
    raw as string,
    { maxLength: NOTE_CONTENT_MAX_LENGTH },
    'note',
    'content',
  )
}

function assertNoteHeight(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < NOTE_HEIGHT_MIN || raw > NOTE_HEIGHT_MAX) {
    throw new DomainError('INVALID_SCRIPT_INPUT', { resource: 'note', field: 'height' })
  }
  return raw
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
      createdAt: now,
      updatedAt: now,
    }
    state.notes.unshift(record)
    return toDto(record)
  })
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
    note.updatedAt = nowIso()
    return toDto(note)
  })
}

export async function deleteNote(store: LocalStore, noteId: string): Promise<null> {
  await store.update((state) => {
    const index = state.notes.findIndex(item => item.id === noteId)
    if (index === -1) {
      throw new DomainError('NOTE_NOT_FOUND', { noteId })
    }
    state.notes.splice(index, 1)
  })
  return null
}
