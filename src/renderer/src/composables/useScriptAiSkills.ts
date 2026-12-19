/**
 * AI skill state projected from the unified SQLite skill library: list, pinning, validation and
 * CRUD through the skills IPC surface.
 *
 * The old `lamp:ai-skills:v1` local-storage list is imported once into the database and kept as a
 * read-only backup. Every mutation refreshes the shared store so the composer, quick pins and the
 * management dialog stay in sync; main still resolves skill bodies from the database on each send.
 */

import type {
  SkillDto,
  SkillInvocation,
  SkillSource,
  SkillUpdateInput,
} from '@shared/types'
import { call } from '@renderer/lib/api'
import {
  isLegacyAiSkillsMigrated,
  markLegacyAiSkillsMigrated,
  readLegacyAiSkills,
} from '@renderer/utils/script-ai-storage'
import {
  isSkillInvocation,
  isUserInvocableSkill,
  resolveSkillExposure,
  SKILL_AI_PINNED_MAX,
  SKILL_ARGUMENTS_HINT_MAX_LENGTH,
  SKILL_CONTENT_MAX_LENGTH,
  SKILL_DESCRIPTION_MAX_LENGTH,
  SKILL_HANDLE_MAX_LENGTH,
  SKILL_NAME_MAX_LENGTH,
} from '@shared/types'
import { isValidSkillHandle, normalizeSkillHandle } from '@shared/utils/skill-handle'
import { computed, ref } from 'vue'

export { normalizeSkillHandle }

export interface AiSkill {
  id: string
  label: string
  handle: string
  prompt: string
  description: string
  pinned: boolean
  exposed: boolean
  argumentsHint: string
  invocation: SkillInvocation
  enabled: boolean
  source: SkillSource
  isCore: boolean
  updatedAt: string
}

export interface AiSkillDraft {
  label: string
  handle: string
  description: string
  prompt: string
  argumentsHint: string
  invocation: SkillInvocation
  exposed: boolean
}

export type SkillValidationCode
  = | 'labelRequired'
    | 'labelTooLong'
    | 'handleRequired'
    | 'handleTooLong'
    | 'handlePattern'
    | 'promptRequired'
    | 'promptTooLong'
    | 'descriptionTooLong'
    | 'argumentsHintTooLong'
    | 'nameTaken'
    | 'handleTaken'
    | 'missing'
    | 'pinLimit'
    | 'failed'

export type SaveSkillResult
  = | { ok: true, pinned?: boolean }
    | { ok: false, code: SkillValidationCode, max?: number }

export const MAX_PINNED_SKILLS = SKILL_AI_PINNED_MAX
export const MAX_SKILL_LABEL = SKILL_NAME_MAX_LENGTH
export const MAX_SKILL_HANDLE = SKILL_HANDLE_MAX_LENGTH
export const MAX_SKILL_PROMPT = SKILL_CONTENT_MAX_LENGTH
export const MAX_SKILL_DESCRIPTION = SKILL_DESCRIPTION_MAX_LENGTH
export const MAX_SKILL_ARGUMENTS_HINT = SKILL_ARGUMENTS_HINT_MAX_LENGTH

export function isSkillHandleTaken(skills: AiSkill[], handle: string, excludeId = ''): boolean {
  const target = normalizeSkillHandle(handle).toLowerCase()
  if (!target)
    return false
  return skills.some(skill => skill.id !== excludeId && skill.handle.toLowerCase() === target)
}

function toAiSkill(dto: SkillDto): AiSkill {
  return {
    id: dto.id,
    label: dto.name,
    handle: dto.handle,
    prompt: dto.content,
    description: dto.description,
    pinned: dto.aiPinned,
    exposed: dto.aiExposed,
    argumentsHint: dto.argumentsHint,
    invocation: dto.invocation,
    enabled: dto.enabled,
    source: dto.source,
    isCore: dto.isCore,
    updatedAt: dto.updatedAt,
  }
}

let migrationPromise: Promise<void> | null = null

function ensureLegacyMigration(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      if (isLegacyAiSkillsMigrated())
        return
      const legacy = readLegacyAiSkills()
      if (legacy.length > 0)
        await call(window.api.skills.importAiLegacy({ skills: legacy }))
      markLegacyAiSkillsMigrated()
    })().catch((cause) => {
      migrationPromise = null
      throw cause
    })
  }
  return migrationPromise
}

const store = ref<AiSkill[]>([])
const loading = ref(false)
let loaded = false
let loadPromise: Promise<void> | null = null

async function loadSkills(force = false): Promise<void> {
  if (loadPromise)
    return loadPromise
  if (loaded && !force)
    return
  loading.value = true
  loadPromise = (async () => {
    try {
      await ensureLegacyMigration()
      const overview = await call(window.api.skills.overview())
      store.value = overview.installed.map(toAiSkill)
      loaded = true
    }
    finally {
      loading.value = false
      loadPromise = null
    }
  })()
  return loadPromise
}

export function useScriptAiSkills() {
  function checkDraft(draft: AiSkillDraft, excludeId?: string): SaveSkillResult | null {
    const label = draft.label.trim()
    const handle = normalizeSkillHandle(draft.handle)
    const prompt = draft.prompt.trim()
    const description = draft.description.trim()
    const argumentsHint = draft.argumentsHint.trim()
    if (!label)
      return { ok: false, code: 'labelRequired' }
    if (label.length > MAX_SKILL_LABEL)
      return { ok: false, code: 'labelTooLong', max: MAX_SKILL_LABEL }
    if (!handle)
      return { ok: false, code: 'handleRequired' }
    if (handle.length > MAX_SKILL_HANDLE)
      return { ok: false, code: 'handleTooLong', max: MAX_SKILL_HANDLE }
    if (!isValidSkillHandle(handle))
      return { ok: false, code: 'handlePattern' }
    if (description.length > MAX_SKILL_DESCRIPTION)
      return { ok: false, code: 'descriptionTooLong', max: MAX_SKILL_DESCRIPTION }
    if (!prompt)
      return { ok: false, code: 'promptRequired' }
    if (prompt.length > MAX_SKILL_PROMPT)
      return { ok: false, code: 'promptTooLong', max: MAX_SKILL_PROMPT }
    if (argumentsHint.length > MAX_SKILL_ARGUMENTS_HINT)
      return { ok: false, code: 'argumentsHintTooLong', max: MAX_SKILL_ARGUMENTS_HINT }
    const loweredLabel = label.toLowerCase()
    if (store.value.some(skill => skill.id !== excludeId && skill.label.toLowerCase() === loweredLabel))
      return { ok: false, code: 'nameTaken' }
    if (isSkillHandleTaken(store.value, handle, excludeId))
      return { ok: false, code: 'handleTaken' }
    return null
  }

  function normalizeDraft(draft: AiSkillDraft): AiSkillDraft {
    const invocation = isSkillInvocation(draft.invocation)
      ? draft.invocation
      : 'both'
    return {
      label: draft.label.trim(),
      handle: normalizeSkillHandle(draft.handle),
      description: draft.description.trim(),
      prompt: draft.prompt.trim(),
      argumentsHint: draft.argumentsHint.trim(),
      invocation,
      exposed: resolveSkillExposure(invocation, draft.exposed),
    }
  }

  const skills = computed<AiSkill[]>(() => [...store.value].sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned
        ? -1
        : 1
    }
    const byTime = b.updatedAt.localeCompare(a.updatedAt)
    return byTime !== 0
      ? byTime
      : a.label.localeCompare(b.label)
  }))

  const userSkills = computed<AiSkill[]>(() => skills.value.filter(isUserInvocableSkill))

  const pinnedSkills = computed<AiSkill[]>(() => userSkills.value.filter(skill => skill.pinned))

  const pinnedCount = computed(() => store.value.filter(skill => skill.pinned).length)

  async function togglePin(id: string): Promise<SaveSkillResult> {
    const target = store.value.find(skill => skill.id === id)
    if (!target)
      return { ok: false, code: 'missing' }
    if (!target.pinned && pinnedCount.value >= MAX_PINNED_SKILLS)
      return { ok: false, code: 'pinLimit', max: MAX_PINNED_SKILLS }
    try {
      await call(window.api.skills.update(id, { aiPinned: !target.pinned }))
      await loadSkills(true)
      return { ok: true }
    }
    catch {
      return { ok: false, code: 'failed' }
    }
  }

  async function addSkill(draft: AiSkillDraft): Promise<SaveSkillResult> {
    const failure = checkDraft(draft)
    if (failure)
      return failure
    const normalized = normalizeDraft(draft)
    const pinned = pinnedCount.value < MAX_PINNED_SKILLS
    try {
      await call(window.api.skills.create({
        name: normalized.label,
        description: normalized.description,
        category: 'craft',
        content: normalized.prompt,
        handle: normalized.handle,
        aiExposed: normalized.exposed,
        aiPinned: pinned,
        argumentsHint: normalized.argumentsHint,
        invocation: normalized.invocation,
      }))
      await loadSkills(true)
      return { ok: true, pinned }
    }
    catch {
      return { ok: false, code: 'failed' }
    }
  }

  async function updateSkill(id: string, draft: AiSkillDraft): Promise<SaveSkillResult> {
    const target = store.value.find(skill => skill.id === id)
    if (!target)
      return { ok: false, code: 'missing' }
    const failure = checkDraft(draft, id)
    if (failure)
      return failure
    const normalized = normalizeDraft(draft)
    const patch: SkillUpdateInput = {
      name: normalized.label,
      description: normalized.description,
      content: normalized.prompt,
      handle: normalized.handle,
      argumentsHint: normalized.argumentsHint,
      invocation: normalized.invocation,
      aiExposed: normalized.exposed,
    }
    try {
      await call(window.api.skills.update(id, patch))
      await loadSkills(true)
      return { ok: true }
    }
    catch {
      return { ok: false, code: 'failed' }
    }
  }

  async function removeSkill(id: string): Promise<boolean> {
    try {
      await call(window.api.skills.remove(id))
      await loadSkills(true)
      return true
    }
    catch {
      return false
    }
  }

  return {
    skills,
    userSkills,
    pinnedSkills,
    pinnedCount,
    loading,
    refresh: () => loadSkills(true),
    togglePin,
    addSkill,
    updateSkill,
    removeSkill,
  }
}
