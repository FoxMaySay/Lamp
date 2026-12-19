/**
 * AI skill runtime: resolves user-mounted skill refs from SQLite, expands template variables into
 * the current user message, and backs the model-facing `invoke_skill` tool under budget limits.
 *
 * The renderer only ever sends a skill id and optional raw arguments; every skill body comes from
 * the main-process database at send time, so editing a skill takes effect on the next message
 * without starting a new conversation. Skill bodies are fenced as `<skill>` blocks inside the
 * user message instead of tail system messages so history replay stays faithful.
 */

import type { ScriptAiPromptCopy } from '@shared/ai/prompts'
import type { AiChatSkillRef, ScriptAiSkillUse, ScriptBlock } from '@shared/types'
import type { SkillRecord } from '../data/store'
import { fillPrompt } from '@shared/ai/prompts'
import { isModelInvocableSkill, isUserInvocableSkill } from '@shared/types'
import { parseJsonObjectText } from './ai-json'
import { DomainError } from './errors'

const SKILL_EXPANSION_MAX_CHARS = 8000
const SKILL_SELECTION_MAX_CHARS = 2000
const SKILL_SINGLE_INVOKE_TOKEN_LIMIT = 5000
const SKILL_TOTAL_INVOKE_TOKEN_LIMIT = 25_000

export interface SkillExpansionContext {
  args?: string
  selection: string
  sceneTitle: string
  sceneLocation: string
}

export interface SkillCatalogEntry {
  handle: string
  name: string
  description: string
}

function truncateText(text: string, maxChars: number): string {
  return text.length > maxChars
    ? `${text.slice(0, maxChars)}…`
    : text
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/"/gu, '&quot;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
}

export function wrapSkillBody(handle: string, label: string, body: string): string {
  return `<skill handle="${escapeAttr(handle)}" label="${escapeAttr(label)}">\n${body}\n</skill>`
}

export function buildSelectionText(blocks: ScriptBlock[], selectionBlockIds: string[]): string {
  const selected = new Set(selectionBlockIds)
  const picked = blocks
    .filter(block => selected.has(block.id))
    .map(block => block.text.trim())
    .filter(text => text !== '')
    .join('\n')
  return truncateText(picked, SKILL_SELECTION_MAX_CHARS)
}

export function expandSkillTemplate(template: string, context: SkillExpansionContext): string {
  const args = (context.args ?? '').trim()
  const tokens = args === ''
    ? []
    : args.split(/\s+/u)
  const hasArgsPlaceholder = /\$ARGUMENTS\b/u.test(template) || /\$[1-9](?!\d)/u.test(template)
  let expanded = template
  expanded = expanded.replace(/\$ARGUMENTS\b/gu, () => args)
  expanded = expanded.replace(/\$([1-9])(?!\d)/gu, (_match, digit: string) => tokens[Number(digit) - 1] ?? '')
  expanded = expanded.replace(/\{\{\s*selection\s*\}\}/gu, () => truncateText(context.selection, SKILL_SELECTION_MAX_CHARS))
  expanded = expanded.replace(/\{\{\s*scene_title\s*\}\}/gu, () => context.sceneTitle)
  expanded = expanded.replace(/\{\{\s*scene_location\s*\}\}/gu, () => context.sceneLocation)
  if (args !== '' && !hasArgsPlaceholder)
    expanded = `${expanded.trimEnd()}\n\n${args}`
  if (expanded.length > SKILL_EXPANSION_MAX_CHARS)
    throw new DomainError('AI_SKILL_EXPANDED_TOO_LONG', { max: SKILL_EXPANSION_MAX_CHARS })
  return expanded
}

export function resolveSkillRefs(
  skills: SkillRecord[],
  refs: AiChatSkillRef[],
  context: { selection: string, sceneTitle: string, sceneLocation: string },
): ScriptAiSkillUse[] {
  const uses: ScriptAiSkillUse[] = []
  const seen = new Set<string>()
  for (const ref of refs) {
    if (seen.has(ref.id))
      continue
    const skill = skills.find(record => record.id === ref.id)
    if (!skill || !isUserInvocableSkill(skill))
      throw new DomainError('SKILL_NOT_FOUND', { skillId: ref.id })
    seen.add(ref.id)
    const args = ref.args?.trim() || undefined
    const expanded = expandSkillTemplate(skill.content, {
      ...(args
        ? { args }
        : {}),
      selection: context.selection,
      sceneTitle: context.sceneTitle,
      sceneLocation: context.sceneLocation,
    })
    uses.push({
      id: skill.id,
      handle: skill.handle,
      label: skill.name,
      ...(args
        ? { args }
        : {}),
      expanded,
    })
  }
  return uses
}

export function renderSkillUserMessage(text: string, skills: ScriptAiSkillUse[]): string {
  const parts: string[] = []
  const trimmed = text.trim()
  if (trimmed !== '')
    parts.push(trimmed)
  for (const skill of skills) {
    const body = skill.expanded.trim()
    if (body !== '')
      parts.push(wrapSkillBody(skill.handle, skill.label, body))
  }
  if (parts.length === 0 && skills.length > 0)
    return skills.map(skill => skill.label).join(' / ')
  return parts.join('\n\n')
}

function firstLine(text: string): string {
  const line = text
    .split('\n')
    .map(item => item.replace(/^#{1,6}\s+/u, '').replace(/^[-*\d.)\s]+/u, '').trim())
    .find(item => item !== '')
  return (line ?? '').slice(0, 80)
}

export function buildSkillCatalog(skills: SkillRecord[], excludedIds: ReadonlySet<string> = new Set()): SkillCatalogEntry[] {
  return skills
    .filter(skill => isModelInvocableSkill(skill) && !excludedIds.has(skill.id))
    .map(skill => ({
      handle: skill.handle,
      name: skill.name,
      description: (skill.description.trim() || firstLine(skill.content)).replace(/\s+/gu, ' '),
    }))
}

function tokenWeight(char: string): number {
  const code = char.codePointAt(0) ?? 0
  if (code >= 0x2E80)
    return 1
  return /\s/u.test(char)
    ? 0
    : 0.25
}

function approxTokens(text: string): number {
  let total = 0
  for (const char of text)
    total += tokenWeight(char)
  return Math.ceil(total)
}

function truncateToTokens(text: string, maxTokens: number): string {
  let total = 0
  let end = 0
  const chars = Array.from(text)
  for (let index = 0; index < chars.length; index += 1) {
    total += tokenWeight(chars[index] ?? '')
    if (Math.ceil(total) > maxTokens)
      break
    end = index + 1
  }
  return chars.slice(0, end).join('')
}

export type InvokeSkillResult
  = | { ok: true, handle: string, label: string, text: string }
    | { ok: false, text: string }

export interface InvokeSkillSession {
  invoke: (rawArguments: string) => InvokeSkillResult
}

export function createInvokeSkillSession(
  skills: SkillRecord[],
  copy: ScriptAiPromptCopy,
  mountedSkills: ReadonlyArray<{ handle: string }> = [],
): InvokeSkillSession {
  const called = new Set(mountedSkills.map(skill => skill.handle.toLowerCase()))
  let totalTokens = 0

  function fitBody(content: string): { text: string, tokens: number } {
    const tokens = approxTokens(content)
    if (tokens <= SKILL_SINGLE_INVOKE_TOKEN_LIMIT)
      return { text: content, tokens }
    return {
      text: `${truncateToTokens(content, SKILL_SINGLE_INVOKE_TOKEN_LIMIT)}\n${copy.invokeSkill.truncated}`,
      tokens: SKILL_SINGLE_INVOKE_TOKEN_LIMIT,
    }
  }

  return {
    invoke(rawArguments: string): InvokeSkillResult {
      const text = rawArguments.trim()
      const parsed = text === ''
        ? {}
        : parseJsonObjectText(text)
      const handle = parsed && typeof parsed.handle === 'string'
        ? parsed.handle.trim()
        : ''
      if (!handle)
        return { ok: false, text: copy.invokeSkill.invalid }
      const lower = handle.toLowerCase()
      const skill = skills.find(record => record.handle.toLowerCase() === lower)
      if (!skill || !isModelInvocableSkill(skill)) {
        return {
          ok: false,
          text: fillPrompt(copy.invokeSkill.notFound, { handle }),
        }
      }
      if (called.has(lower)) {
        return {
          ok: false,
          text: fillPrompt(copy.invokeSkill.alreadyLoaded, { handle }),
        }
      }
      const fitted = fitBody(skill.content.trim())
      if (totalTokens + fitted.tokens > SKILL_TOTAL_INVOKE_TOKEN_LIMIT) {
        return {
          ok: false,
          text: fillPrompt(copy.invokeSkill.budgetExceeded, { handle }),
        }
      }
      called.add(lower)
      totalTokens += fitted.tokens
      return {
        ok: true,
        handle: skill.handle,
        label: skill.name,
        text: wrapSkillBody(skill.handle, skill.name, fitted.text),
      }
    },
  }
}
