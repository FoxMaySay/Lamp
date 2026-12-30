/**
 * Todo DTOs and validation helpers shared by main, preload and renderer.
 *
 * Timestamps are UTC ISO-8601 strings and `completed` crosses the IPC boundary as a boolean.
 */

export const TODO_FILTERS = ['all', 'active', 'completed'] as const

export type TodoFilter = (typeof TODO_FILTERS)[number]

export interface Todo {
  id: number
  title: string
  completed: boolean
  createdAt: string
  updatedAt: string
}

export function isTodoFilter(value: unknown): value is TodoFilter {
  return typeof value === 'string' && (TODO_FILTERS as readonly string[]).includes(value)
}

export function normalizeTodoTitle(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const title = value.trim()
  return title.length > 0
    ? title
    : null
}
