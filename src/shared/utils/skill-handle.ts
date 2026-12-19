/**
 * Shared skill-handle rules: normalization, validation, derivation from names and unique allocation.
 *
 * Main-process seeding/import and renderer form validation share these helpers so length limits,
 * allowed characters and conflict-suffix behavior never drift between processes.
 */

import { SKILL_HANDLE_MAX_LENGTH } from '../types/settings'

const HANDLE_PATTERN = /^[\p{L}\p{N}_ -]+$/u

export function normalizeSkillHandle(value: string): string {
  return value.replace(/\s+/gu, ' ').trim().slice(0, SKILL_HANDLE_MAX_LENGTH).trim()
}

export function isValidSkillHandle(value: string): boolean {
  return value !== '' && value.length <= SKILL_HANDLE_MAX_LENGTH && HANDLE_PATTERN.test(value)
}

export function deriveSkillHandle(name: string, fallback: string): string {
  const clean = (value: string): string =>
    normalizeSkillHandle(value.replace(/[^\p{L}\p{N}_ -]/gu, ''))
  return clean(name) || clean(fallback) || 'skill'
}

export function uniqueSkillHandle(candidate: string, used: Set<string>): string {
  let handle = candidate
  let index = 2
  while (used.has(handle.toLowerCase())) {
    const suffix = String(index)
    handle = `${candidate.slice(0, Math.max(1, SKILL_HANDLE_MAX_LENGTH - suffix.length)).trimEnd()}${suffix}`
    index += 1
  }
  used.add(handle.toLowerCase())
  return handle
}
