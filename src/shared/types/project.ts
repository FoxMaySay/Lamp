/**
 * Project DTOs and limits for grouping personal tasks in the sidebar.
 *
 * A blank project name is reserved for the automatically maintained default project; the renderer
 * translates that sentinel so first launch follows the selected interface language.
 */

export const PROJECT_NAME_MAX_LENGTH = 80

export interface ProjectDto {
  id: string
  name: string
  position: number
  createdAt: string
  updatedAt: string
}

export interface ProjectCreateInput {
  name: string
}

export interface ProjectDeleteResultDto {
  projects: ProjectDto[]
}
