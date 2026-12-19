/**
 * Prompt-side rules for the script AI: locale-aware tool definitions, proposal argument parsing
 * and the budgeted scene-body renderer.
 *
 * The scene body is numbered sample lines rather than JSON: the model never sees block ids it
 * could echo back, and everything from the script is fenced as untrusted data. When the scene
 * exceeds its budget the selection is always kept whole, the head and tail stay verbatim, and the
 * middle is replaced by a deterministic per-block summary instead of silently disappearing.
 */

import type { AppLocale, ScriptAiProposalMode, ScriptBlock } from '@shared/types'
import type { AiToolDefinition } from './ai-client'
import { fillPrompt, getScriptAiPrompts } from '@shared/ai/prompts'
import { isScriptBlockType, SCRIPT_BLOCK_TEXT_MAX_LENGTH, SCRIPT_SCENE_BLOCK_MAX_COUNT } from '@shared/types'
import { createScriptBlock } from '@shared/utils/script-blocks'
import { parseJsonObjectText } from './ai-json'

export const SCRIPT_AI_TOOL_NAME = 'propose_script_blocks'
export const INVOKE_SKILL_TOOL_NAME = 'invoke_skill'
export const SCENE_DIGEST_PREFERENCE_PREFIX = 'ai.sceneDigest.'

export const SCENE_BODY_BUDGET_CHARS = 24_000
const MAX_PROPOSED_BLOCKS = SCRIPT_SCENE_BLOCK_MAX_COUNT
const SUMMARY_EXCERPT_CHARS = 48
const HEAD_SHARE = 0.35
const TAIL_SHARE = 0.35

const CONTEXT_FENCE_TAG = /<(\/?)\s*untrusted_script_context\s*>/giu

export function fenceSafe(text: string): string {
  return text.replace(CONTEXT_FENCE_TAG, '[untrusted_script_context]')
}

export function oneLine(text: string): string {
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

type ScriptAiPromptCopy = ReturnType<typeof getScriptAiPrompts>

export interface SceneBodyRenderResult {
  text: string
  truncated: boolean
  omittedBlocks: number
}

function renderLine(block: ScriptBlock, index: number, selected: boolean, copy: ScriptAiPromptCopy): string {
  const raw = block.text.trim() === ''
    ? copy.context.emptyLine
    : oneLine(block.text)
  const body = fenceSafe(raw)
  const suffix = block.characterId
    ? ` (characterId=${block.characterId})`
    : ''
  return `${selected
    ? '>>> '
    : ''}[${index}] ${block.type}: ${body}${suffix}`
}

function summaryLine(block: ScriptBlock, index: number, copy: ScriptAiPromptCopy): string {
  const excerpt = fenceSafe(oneLine(block.text).slice(0, SUMMARY_EXCERPT_CHARS))
  return fillPrompt(copy.context.summaryLine, {
    index,
    type: block.type,
    text: excerpt,
  })
}

/**
 * Renders the scene numbered lines within a character budget.
 *
 * Priority: selected blocks (always whole) → head and tail runs of unselected blocks → a compact
 * per-block summary of the omitted middle. If even the summary cannot fit, the remaining count is
 * reported with the omitted marker, so a truncated body never hides how much was left out.
 */
export function renderSceneBody(
  blocks: ScriptBlock[],
  selectedIds: ReadonlySet<string>,
  copy: ScriptAiPromptCopy,
  budgetChars = SCENE_BODY_BUDGET_CHARS,
  digest = '',
): SceneBodyRenderResult {
  if (blocks.length === 0)
    return { text: copy.context.emptyBody, truncated: false, omittedBlocks: 0 }

  const lines = blocks.map((block, index) => renderLine(block, index, selectedIds.has(block.id), copy))
  const joined = lines.join('\n')
  if (joined.length <= budgetChars)
    return { text: joined, truncated: false, omittedBlocks: 0 }

  const trimmedDigest = digest.trim()
  if (trimmedDigest !== '') {
    const selectedLines: string[] = []
    blocks.forEach((block, index) => {
      if (selectedIds.has(block.id))
        selectedLines.push(lines[index] ?? '')
    })
    const omitted = blocks.length - selectedLines.length
    const header = copy.context.sceneDigestHeader
    const selectedText = selectedLines.join('\n')
    const remaining = Math.max(80, budgetChars - selectedText.length - header.length - 80)
    const digestText = fenceSafe(oneLine(trimmedDigest)).slice(0, remaining)
    const parts: string[] = []
    if (selectedLines.length > 0)
      parts.push(selectedText, '')
    parts.push(header, digestText)
    if (omitted > 0)
      parts.push(fillPrompt(copy.context.omitted, { count: omitted }))
    return {
      text: parts.join('\n'),
      truncated: true,
      omittedBlocks: omitted,
    }
  }

  const selected = new Set<number>()
  const unselected: number[] = []
  blocks.forEach((block, index) => {
    if (selectedIds.has(block.id))
      selected.add(index)
    else
      unselected.push(index)
  })

  const selectedChars = [...selected].reduce((total, index) => total + (lines[index]?.length ?? 0) + 1, 0)
  const remaining = Math.max(0, budgetChars - selectedChars)

  const head: number[] = []
  const headBudget = Math.floor(remaining * HEAD_SHARE)
  let usedHead = 0
  for (const index of unselected) {
    const length = (lines[index]?.length ?? 0) + 1
    if (usedHead + length > headBudget)
      break
    head.push(index)
    usedHead += length
  }

  const kept = new Set<number>([
    ...selected,
    ...head,
  ])
  const tail: number[] = []
  const tailBudget = Math.floor(remaining * TAIL_SHARE)
  let usedTail = 0
  for (let cursor = unselected.length - 1; cursor >= 0; cursor -= 1) {
    const index = unselected[cursor]
    if (index === undefined || kept.has(index))
      continue
    const length = (lines[index]?.length ?? 0) + 1
    if (usedTail + length > tailBudget)
      break
    tail.push(index)
    kept.add(index)
    usedTail += length
  }
  tail.reverse()

  const omitted = unselected.filter(index => !kept.has(index))
  const summaryBudget = Math.max(0, budgetChars - selectedChars - usedHead - usedTail)
  const summaryByBlock = new Map<number, string>()
  let summarizedChars = 0
  for (const index of omitted) {
    const block = blocks[index]
    if (!block)
      continue
    const line = summaryLine(block, index, copy)
    if (summarizedChars + line.length + 1 > summaryBudget)
      break
    summaryByBlock.set(index, line)
    summarizedChars += line.length + 1
  }

  const output: string[] = []

  let cursor = 0
  while (cursor < blocks.length) {
    if (kept.has(cursor)) {
      output.push(lines[cursor] ?? '')
      cursor += 1
      continue
    }
    const run: number[] = []
    while (cursor < blocks.length && !kept.has(cursor)) {
      run.push(cursor)
      cursor += 1
    }
    const summarized = run.filter(index => summaryByBlock.has(index))
    const rest = run.length - summarized.length
    if (summarized.length > 0) {
      output.push(copy.context.summaryHeader)
      for (const index of summarized)
        output.push(summaryByBlock.get(index) ?? '')
    }
    if (rest > 0)
      output.push(fillPrompt(copy.context.omitted, { count: rest }))
  }

  return {
    text: output.join('\n'),
    truncated: true,
    omittedBlocks: omitted.length,
  }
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
