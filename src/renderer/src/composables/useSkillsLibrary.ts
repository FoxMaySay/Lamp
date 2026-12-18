/**
 * Skills library state: installed list and offline catalog from main, plus single-flight
 * enable/install/create/import/remove actions that refresh the overview after each success.
 */

import type { SkillCatalogEntryDto, SkillCreateInput, SkillDto, SkillImportInput } from '@shared/types'
import { call } from '@renderer/lib/api'
import { ref } from 'vue'

export function useSkillsLibrary() {
  const installed = ref<SkillDto[]>([])
  const catalog = ref<SkillCatalogEntryDto[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const operatingId = ref<string | null>(null)

  async function refresh(): Promise<void> {
    const overview = await call(window.api.skills.overview())
    installed.value = overview.installed
    catalog.value = overview.catalog
  }

  async function load(): Promise<void> {
    if (loading.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      await refresh()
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

  async function run(key: string, action: () => Promise<unknown>): Promise<void> {
    if (operatingId.value) {
      return
    }
    operatingId.value = key
    try {
      await action()
      await refresh()
    }
    finally {
      operatingId.value = null
    }
  }

  async function setEnabled(skillId: string, enabled: boolean): Promise<void> {
    await run(skillId, () => call(window.api.skills.setEnabled(skillId, enabled)))
  }

  async function installCatalog(catalogId: string): Promise<void> {
    await run(`catalog:${catalogId}`, () => call(window.api.skills.installCatalog(catalogId)))
  }

  async function createSkill(input: SkillCreateInput): Promise<void> {
    await run('draft:created', () => call(window.api.skills.create(input)))
  }

  async function importSkill(input: SkillImportInput): Promise<void> {
    await run('draft:upload', () => call(window.api.skills.importFile(input)))
  }

  async function removeSkill(skillId: string): Promise<void> {
    await run(skillId, () => call(window.api.skills.remove(skillId)))
  }

  return {
    installed,
    catalog,
    loading,
    error,
    operatingId,
    load,
    refresh,
    setEnabled,
    installCatalog,
    createSkill,
    importSkill,
    removeSkill,
  }
}
