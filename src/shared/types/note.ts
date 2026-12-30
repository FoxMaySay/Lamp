/**
 * Inspiration note DTOs, length limit and height bounds.
 *
 * Height is stored per note in pixels so the board keeps each card's manually dragged size across restarts.
 */

export const NOTE_CONTENT_MAX_LENGTH = 10_000
export const NOTE_HEIGHT_MIN = 120
export const NOTE_HEIGHT_MAX = 720
export const NOTE_HEIGHT_DEFAULT = 200

export interface NoteDto {
  id: string
  content: string
  height: number
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export interface NoteCreateInput {
  content?: string
  height?: number
}

export interface NoteUpdateInput {
  content?: string
  height?: number
  pinned?: boolean
}
