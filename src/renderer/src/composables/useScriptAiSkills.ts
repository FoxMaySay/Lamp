/**
 * Skill library behind the AI panel: one flat collection where built-in and user entries are the same.
 *
 * A skill has three faces: the label is for humans picking one, the handle feeds the `/` menu in the
 * composer, and the prompt is the instruction the model reads. The panel only shows pinned skills
 * (at most 4); the rest stay in the list until pinned. Stored in local storage on this device only.
 */

import { i18n } from '@renderer/i18n'
import { getScriptAiPrompts } from '@shared/ai/prompts'
import { computed, ref } from 'vue'

export interface AiSkill {
  id: string
  label: string
  handle: string
  prompt: string
  pinned: boolean
  updatedAt: number
}

export type SkillValidationCode
  = | 'labelRequired'
    | 'labelTooLong'
    | 'handleRequired'
    | 'handleTooLong'
    | 'handlePattern'
    | 'promptRequired'
    | 'promptTooLong'
    | 'nameTaken'
    | 'handleTaken'
    | 'missing'
    | 'pinLimit'
    | 'limit'

export type SaveSkillResult
  = | { ok: true, pinned?: boolean }
    | { ok: false, code: SkillValidationCode, max?: number }

const STORAGE_KEY = 'lamp:ai-skills:v1'

export const MAX_PINNED_SKILLS = 4
export const MAX_SKILLS = 12
export const MAX_SKILL_LABEL = 16
export const MAX_SKILL_HANDLE = 16
export const MAX_SKILL_PROMPT = 240

const HANDLE_PATTERN = /^[\p{L}\p{N}_ -]+$/u

export function normalizeSkillHandle(value: string): string {
  return value.replace(/\s+/gu, ' ').trim().slice(0, MAX_SKILL_HANDLE).trim()
}

export function isSkillHandleTaken(skills: AiSkill[], handle: string, excludeId = ''): boolean {
  const target = normalizeSkillHandle(handle).toLowerCase()
  if (!target)
    return false
  return skills.some(skill => skill.id !== excludeId && skill.handle.toLowerCase() === target)
}

const DEFAULT_SKILL_SEEDS = [
  'continue-scene',
  'rewrite-selection',
  'add-dialogue',
  'check-format',
] as const

function seed(): AiSkill[] {
  const prompts = getScriptAiPrompts(i18n.global.locale.value === 'zh'
    ? 'zh'
    : 'en').defaultSkills
  return DEFAULT_SKILL_SEEDS.map((id) => {
    const prefix = `script.editor.ai.defaultSkills.${id}`
    return {
      id,
      label: i18n.global.t(`${prefix}.label`),
      handle: i18n.global.t(`${prefix}.handle`),
      prompt: prompts[id],
      pinned: true,
      updatedAt: 0,
    }
  })
}

function toHandle(label: string): string {
  const base = normalizeSkillHandle(label.replace(/[^\p{L}\p{N}_ -]/gu, ''))
  return base || 'skill'
}

function uniqueHandle(candidate: string, used: Set<string>): string {
  let handle = candidate
  let index = 2
  while (used.has(handle.toLowerCase())) {
    const suffix = String(index)
    handle = `${candidate.slice(0, MAX_SKILL_HANDLE - suffix.length).trimEnd()}${suffix}`
    index += 1
  }
  used.add(handle.toLowerCase())
  return handle
}

function normalize(raw: unknown): AiSkill[] {
  if (!Array.isArray(raw))
    return seed()

  const seenIds = new Set<string>()
  const usedHandles = new Set<string>()
  let pinned = 0

  return raw
    .filter((item): item is Record<string, unknown> => {
      if (!item || typeof item !== 'object')
        return false
      const record = item as Record<string, unknown>
      if (typeof record.id !== 'string' || typeof record.label !== 'string' || typeof record.prompt !== 'string')
        return false
      if (seenIds.has(record.id))
        return false
      seenIds.add(record.id)
      return true
    })
    .slice(0, MAX_SKILLS)
    .map((item) => {
      const keepPinned = item.pinned === true && pinned < MAX_PINNED_SKILLS
      if (keepPinned)
        pinned += 1

      const rawHandle = typeof item.handle === 'string'
        ? normalizeSkillHandle(item.handle)
        : ''
      const usable = rawHandle && HANDLE_PATTERN.test(rawHandle) && !usedHandles.has(rawHandle.toLowerCase())

      return {
        id: item.id as string,
        label: item.label as string,
        handle: usable
          ? uniqueHandle(rawHandle, usedHandles)
          : uniqueHandle(toHandle(item.label as string), usedHandles),
        prompt: item.prompt as string,
        pinned: keepPinned,
        updatedAt: typeof item.updatedAt === 'number'
          ? item.updatedAt
          : 0,
      }
    })
}

function readStored(): unknown {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw
      ? JSON.parse(raw) as unknown
      : null
  }
  catch {
    return null
  }
}

function writeStored(skills: AiSkill[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(skills))
  }
  catch {

  }
}

const store = ref<AiSkill[]>(normalize(readStored()))

export function useScriptAiSkills() {
  function commit(next: AiSkill[]): void {
    store.value = next
    writeStored(next)
  }

  const skills = computed<AiSkill[]>(() => [...store.value].sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned
        ? -1
        : 1
    }
    return b.updatedAt - a.updatedAt
  }))

  const pinnedSkills = computed<AiSkill[]>(() => skills.value.filter(skill => skill.pinned))

  const pinnedCount = computed(() => store.value.filter(skill => skill.pinned).length)

  function checkDraft(handle: string, label: string, prompt: string, excludeId?: string): SaveSkillResult | null {
    if (!label)
      return { ok: false, code: 'labelRequired' }
    if (label.length > MAX_SKILL_LABEL)
      return { ok: false, code: 'labelTooLong', max: MAX_SKILL_LABEL }
    if (!handle)
      return { ok: false, code: 'handleRequired' }
    if (handle.length > MAX_SKILL_HANDLE)
      return { ok: false, code: 'handleTooLong', max: MAX_SKILL_HANDLE }
    if (!HANDLE_PATTERN.test(handle))
      return { ok: false, code: 'handlePattern' }
    if (!prompt)
      return { ok: false, code: 'promptRequired' }
    if (prompt.length > MAX_SKILL_PROMPT)
      return { ok: false, code: 'promptTooLong', max: MAX_SKILL_PROMPT }
    if (store.value.some(skill => skill.id !== excludeId && skill.label === label))
      return { ok: false, code: 'nameTaken' }
    if (isSkillHandleTaken(store.value, handle, excludeId))
      return { ok: false, code: 'handleTaken' }
    return null
  }

  function togglePin(id: string): SaveSkillResult {
    const target = store.value.find(skill => skill.id === id)
    if (!target)
      return { ok: false, code: 'missing' }
    if (!target.pinned && pinnedCount.value >= MAX_PINNED_SKILLS)
      return { ok: false, code: 'pinLimit', max: MAX_PINNED_SKILLS }

    commit(store.value.map(skill => skill.id === id
      ? { ...skill, pinned: !skill.pinned }
      : skill))
    return { ok: true }
  }

  function addSkill(handle: string, label: string, prompt: string): SaveSkillResult {
    const normalizedHandle = normalizeSkillHandle(handle)
    const trimmedLabel = label.trim()
    const trimmedPrompt = prompt.trim()
    const failure = checkDraft(normalizedHandle, trimmedLabel, trimmedPrompt)
    if (failure)
      return failure
    if (store.value.length >= MAX_SKILLS)
      return { ok: false, code: 'limit', max: MAX_SKILLS }

    const id = `skill-${Date.now().toString(36)}`
    const pinned = pinnedCount.value < MAX_PINNED_SKILLS
    commit([
      ...store.value,
      {
        id,
        label: trimmedLabel,
        handle: normalizedHandle,
        prompt: trimmedPrompt,
        pinned,
        updatedAt: Date.now(),
      },
    ])
    return { ok: true, pinned }
  }

  function updateSkill(id: string, handle: string, label: string, prompt: string): SaveSkillResult {
    if (!store.value.some(skill => skill.id === id))
      return { ok: false, code: 'missing' }

    const normalizedHandle = normalizeSkillHandle(handle)
    const trimmedLabel = label.trim()
    const trimmedPrompt = prompt.trim()
    const failure = checkDraft(normalizedHandle, trimmedLabel, trimmedPrompt, id)
    if (failure)
      return failure

    commit(store.value.map(skill => skill.id === id
      ? {
          ...skill,
          label: trimmedLabel,
          handle: normalizedHandle,
          prompt: trimmedPrompt,
          updatedAt: Date.now(),
        }
      : skill))
    return { ok: true }
  }

  function removeSkill(id: string): void {
    commit(store.value.filter(skill => skill.id !== id))
  }

  return {
    skills,
    pinnedSkills,
    pinnedCount,
    togglePin,
    addSkill,
    updateSkill,
    removeSkill,
  }
}
