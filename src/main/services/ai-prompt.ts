/**
 * Prompt assembly for the script AI assistant: locale-aware system prompt, numeric scene context
 * and the single tool that can propose script block edits.
 *
 * Pure and independent of HTTP/state so wording and context budget stay reviewable. Prompt copy is
 * loaded per locale from `@shared/ai/locales`, never from renderer UI bundles. The scene body is
 * rendered as numbered lines rather than JSON: the model never sees block ids it could echo back,
 * and everything from the script is fenced as untrusted data.
 */

import type { AppLocale, ScriptAiProposalMode, ScriptAiRole, ScriptBlock } from '@shared/types'
import type { AiChatMessage, AiToolDefinition } from './ai-client'
import type { SkillCatalogEntry } from './ai-skills'
import { fillPrompt, getScriptAiPrompts } from '@shared/ai/prompts'
import { isScriptBlockType, SCRIPT_BLOCK_TEXT_MAX_LENGTH, SCRIPT_SCENE_BLOCK_MAX_COUNT } from '@shared/types'
import { createScriptBlock } from '@shared/utils/script-blocks'
import { parseJsonObjectText } from './ai-json'

export const SCRIPT_AI_TOOL_NAME = 'propose_script_blocks'
export const INVOKE_SKILL_TOOL_NAME = 'invoke_skill'

const MAX_PROPOSED_BLOCKS = SCRIPT_SCENE_BLOCK_MAX_COUNT

const CONTEXT_BUDGET_CHARS = 24_000
const SKILL_CATALOG_BUDGET_CHARS = 2000

const CONTEXT_FENCE_TAG = /<(\/?)\s*untrusted_script_context\s*>/giu

function fenceSafe(text: string): string {
  return text.replace(CONTEXT_FENCE_TAG, '[untrusted_script_context]')
}

function oneLine(text: string): string {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '')
    .join(' / ')
}

export function buildScriptAiTool(locale: AppLocale): AiToolDefinition {
  const copy = getScriptAiPrompts(locale).tool
  return {
    type: 'function',
    function: {
      name: SCRIPT_AI_TOOL_NAME,
      description: copy.description,
      parameters: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['append', 'replace'],
            description: copy.mode,
          },
          blocks: {
            type: 'array',
            description: copy.blocks,
            minItems: 1,
            maxItems: MAX_PROPOSED_BLOCKS,
            items: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: [
                    'scene',
                    'action',
                    'character',
                    'dialogue',
                    'transition',
                    'note',
                    'shot',
                    'sound',
                    'subtitle',
                  ],
                },
                text: {
                  type: 'string',
                  description: fillPrompt(copy.text, { maxLength: SCRIPT_BLOCK_TEXT_MAX_LENGTH }),
                },
                characterId: {
                  type: 'string',
                  description: copy.characterId,
                },
              },
              required: ['type', 'text'],
            },
          },
        },
        required: ['mode', 'blocks'],
      },
    },
  }
}

export function buildInvokeSkillTool(locale: AppLocale): AiToolDefinition {
  const copy = getScriptAiPrompts(locale).invokeSkill
  return {
    type: 'function',
    function: {
      name: INVOKE_SKILL_TOOL_NAME,
      description: copy.description,
      parameters: {
        type: 'object',
        properties: {
          handle: {
            type: 'string',
            description: copy.handle,
          },
        },
        required: ['handle'],
      },
    },
  }
}

export interface ScriptAiPromptCharacter {
  id: string
  name: string
}

export interface ScriptAiHistoryMessage {
  role: ScriptAiRole
  content: string
}

export interface ScriptAiPromptInput {
  sceneTitle: string
  sceneLocation: string
  blocks: ScriptBlock[]
  characters: ScriptAiPromptCharacter[]
  selectionBlockIds: string[]
  skillCatalog: SkillCatalogEntry[]
  messages: ScriptAiHistoryMessage[]
}

type ScriptAiPromptCopy = ReturnType<typeof getScriptAiPrompts>

function renderLine(block: ScriptBlock, index: number, selected: Set<string>, copy: ScriptAiPromptCopy): string {
  const raw = block.text.trim() === ''
    ? copy.context.emptyLine
    : oneLine(block.text)
  const body = fenceSafe(raw)
  const suffix = block.characterId
    ? ` (characterId=${block.characterId})`
    : ''
  return `${selected.has(block.id)
    ? '>>> '
    : ''}[${index}] ${block.type}: ${body}${suffix}`
}

function renderBody(
  blocks: ScriptBlock[],
  selected: Set<string>,
  copy: ScriptAiPromptCopy,
): { text: string, truncated: boolean } {
  if (blocks.length === 0)
    return { text: copy.context.emptyBody, truncated: false }

  const lines = blocks.map((block, index) => renderLine(block, index, selected, copy))
  const joined = lines.join('\n')
  if (joined.length <= CONTEXT_BUDGET_CHARS)
    return { text: joined, truncated: false }

  const tail: string[] = []
  let used = 0
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] ?? ''
    if (tail.length > 0 && used + line.length + 1 > CONTEXT_BUDGET_CHARS)
      break
    tail.unshift(line)
    used += line.length + 1
  }

  const first = lines[0] ?? ''
  const head = tail[0] === first
    ? []
    : [first]
  const omitted = lines.length - head.length - tail.length

  return {
    text: [
      ...head,
      fillPrompt(copy.context.omitted, { count: omitted }),
      ...tail,
    ].join('\n'),
    truncated: true,
  }
}

function renderSelection(blocks: ScriptBlock[], selected: Set<string>, copy: ScriptAiPromptCopy): string[] {
  const picked = blocks.filter(block => selected.has(block.id))
  if (picked.length === 0)
    return []
  return [
    copy.context.selectionHeader,
    ...picked.map(block => `- ${block.type}: ${fenceSafe(oneLine(block.text))}`),
  ]
}

function renderContext(input: ScriptAiPromptInput, copy: ScriptAiPromptCopy): string {
  const selected = new Set(input.selectionBlockIds)
  const body = renderBody(input.blocks, selected, copy)
  const title = input.sceneTitle.trim() === ''
    ? copy.context.unnamedScene
    : fenceSafe(input.sceneTitle)

  const lines = [
    '<untrusted_script_context>',
    fillPrompt(copy.context.scene, { title }),
  ]
  if (input.sceneLocation.trim() !== '') {
    lines.push(fillPrompt(copy.context.location, {
      location: fenceSafe(input.sceneLocation.trim()),
    }))
  }

  if (input.characters.length > 0) {
    lines.push(copy.context.charactersHeader)
    for (const character of input.characters)
      lines.push(`- ${fenceSafe(character.name)} (characterId=${character.id})`)
  }

  lines.push('', copy.context.bodyHeader, body.text)

  if (body.truncated)
    lines.push('', ...renderSelection(input.blocks, selected, copy))
  else if (selected.size > 0)
    lines.push('', copy.context.selectionHint)

  lines.push('</untrusted_script_context>')
  return lines.join('\n')
}

function renderSkillCatalog(skills: SkillCatalogEntry[], copy: ScriptAiPromptCopy): string {
  if (skills.length === 0)
    return ''
  const lines = [
    fillPrompt(copy.skillCatalog.header, { tool: INVOKE_SKILL_TOOL_NAME }),
  ]
  let used = lines[0]?.length ?? 0
  for (const skill of skills) {
    const line = fillPrompt(copy.skillCatalog.line, {
      handle: skill.handle,
      name: skill.name,
      description: skill.description,
    })
    if (used + line.length + 1 > SKILL_CATALOG_BUDGET_CHARS)
      break
    lines.push(line)
    used += line.length + 1
  }
  return lines.length > 1
    ? lines.join('\n')
    : ''
}

export function buildScriptAiMessages(input: ScriptAiPromptInput, locale: AppLocale): AiChatMessage[] {
  const copy = getScriptAiPrompts(locale)
  const catalog = renderSkillCatalog(input.skillCatalog, copy)
  const system = fillPrompt(copy.system, { tool: SCRIPT_AI_TOOL_NAME })
  const messages: AiChatMessage[] = [
    {
      role: 'system',
      content: catalog === ''
        ? system
        : `${system}\n\n${catalog}`,
    },
    {
      role: 'system',
      content: renderContext(input, copy),
    },
  ]

  for (const message of input.messages)
    messages.push({ role: message.role, content: message.content })

  return messages
}

export interface AiProposalPayload {
  mode: ScriptAiProposalMode
  blocks: ScriptBlock[]
}

export function parseAiProposalArguments(
  raw: string,
  ownedCharacterIds: Set<string>,
): AiProposalPayload | null {
  const parsed = parseJsonObjectText(raw)
  if (!parsed)
    return null

  const mode = parsed.mode === 'append' || parsed.mode === 'replace'
    ? parsed.mode
    : null
  if (!mode)
    return null

  const items = Array.isArray(parsed.blocks)
    ? parsed.blocks
    : []
  const blocks: ScriptBlock[] = []
  for (const item of items.slice(0, MAX_PROPOSED_BLOCKS)) {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      continue
    const record = item as Record<string, unknown>
    if (!isScriptBlockType(record.type) || typeof record.text !== 'string')
      continue
    const text = record.text.trim()
    if (text === '')
      continue
    const characterId = typeof record.characterId === 'string' && ownedCharacterIds.has(record.characterId)
      ? record.characterId
      : undefined
    blocks.push(createScriptBlock(record.type, text.slice(0, SCRIPT_BLOCK_TEXT_MAX_LENGTH), characterId))
  }

  if (blocks.length === 0)
    return null
  return { mode, blocks }
}
