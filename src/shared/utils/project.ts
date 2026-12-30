/**
 * Pure project ordering shared by persistence and renderer state.
 *
 * Position is authoritative; creation time and id keep the order deterministic when legacy rows
 * share a position.
 */

interface PositionedProject {
  id: string
  position: number
  createdAt: string
}

export function sortProjects<T extends PositionedProject>(projects: T[]): T[] {
  return [
    ...projects,
  ].sort((a, b) =>
    a.position - b.position
    || a.createdAt.localeCompare(b.createdAt)
    || a.id.localeCompare(b.id))
}
