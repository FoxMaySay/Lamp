/**
 * Inspiration notes state: list from main plus create/update/remove actions.
 *
 * Notes stay pinned first then newest; mutations replace the matching entry with the persisted DTO
 * so the board never drifts from the store.
 */

import type { NoteCreateInput, NoteDto, NoteUpdateInput } from '@shared/types'
import { call } from '@renderer/lib/api'
import { ref } from 'vue'

function sortNotes(notes: NoteDto[]): NoteDto[] {
  return [...notes].sort((a, b) => {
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

export function useNotes() {
  const notes = ref<NoteDto[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    if (loading.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      notes.value = sortNotes(await call(window.api.notes.list()))
    }
    catch (cause) {
      error.value = cause instanceof Error
        ? cause.message
        : String(cause)
    }
    finally {
      loading.value = false
    }
  }

  async function create(input: NoteCreateInput = {}): Promise<NoteDto> {
    const created = await call(window.api.notes.create(input))
    notes.value = sortNotes([
      created,
      ...notes.value,
    ])
    return created
  }

  async function update(noteId: string, input: NoteUpdateInput): Promise<NoteDto> {
    const updated = await call(window.api.notes.update(noteId, input))
    notes.value = sortNotes(notes.value.map(note => note.id === noteId
      ? updated
      : note))
    return updated
  }

  async function remove(noteId: string): Promise<void> {
    await call(window.api.notes.remove(noteId))
    notes.value = notes.value.filter(note => note.id !== noteId)
  }

  return {
    notes,
    loading,
    error,
    load,
    create,
    update,
    remove,
  }
}
