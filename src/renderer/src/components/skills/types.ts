/**
 * Shared view types for the skills library page and its panels.
 */

import type { SkillCatalogEntryDto, SkillCategory, SkillDto } from '@shared/types'

export type SkillDraftKind = 'upload' | 'created'

export interface SkillDraft {
  kind: SkillDraftKind
  fileName: string
  name: string
  description: string
  category: SkillCategory
  content: string
}

export type SkillDetailTarget
  = | { type: 'installed', skill: SkillDto }
    | { type: 'catalog', item: SkillCatalogEntryDto }
    | { type: 'draft', draft: SkillDraft }

export type InstalledFilter = 'all' | 'enabled' | 'disabled'
