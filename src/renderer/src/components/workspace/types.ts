/**
 * Workspace view-state types plus route-query parsers shared by the page and its toolbar.
 *
 * Query values are validated at the boundary so a hand-edited or stale URL falls back to defaults
 * instead of reaching filters with an unknown value.
 */

export type WorkspaceView = 'all' | 'starred' | 'archived' | 'trash'
export type WorkspaceSort = 'updated' | 'created' | 'nameAsc' | 'nameDesc'
export type WorkspaceLayout = 'grid' | 'list'

export const WORKSPACE_VIEWS: readonly WorkspaceView[] = ['all', 'starred', 'archived', 'trash']
export const WORKSPACE_SORTS: readonly WorkspaceSort[] = [
  'updated',
  'created',
  'nameAsc',
  'nameDesc',
]

export const DEFAULT_WORKSPACE_VIEW: WorkspaceView = 'all'
export const DEFAULT_WORKSPACE_SORT: WorkspaceSort = 'updated'
export const DEFAULT_WORKSPACE_LAYOUT: WorkspaceLayout = 'grid'

export interface WorkspaceCounts {
  all: number
  starred: number
  archived: number
  trash: number
}

export function parseWorkspaceView(value: unknown): WorkspaceView {
  return typeof value === 'string' && (WORKSPACE_VIEWS as readonly string[]).includes(value)
    ? value as WorkspaceView
    : DEFAULT_WORKSPACE_VIEW
}

export function parseWorkspaceSort(value: unknown): WorkspaceSort {
  return typeof value === 'string' && (WORKSPACE_SORTS as readonly string[]).includes(value)
    ? value as WorkspaceSort
    : DEFAULT_WORKSPACE_SORT
}

export function parseWorkspaceLayout(value: unknown): WorkspaceLayout {
  return value === 'list'
    ? 'list'
    : DEFAULT_WORKSPACE_LAYOUT
}
