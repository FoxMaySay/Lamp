/**
 * Main-process AI context builder: turns one turn's stored script, conversation history and
 * `@` references into a layered, cache-friendly message list plus a context manifest.
 *
 * Layers stay in a stable order so provider prefix caching works: A system prompt (+ skill
 * catalog), B script-level memory, C append-only history with proposal result notes, then D the
 * per-turn dynamic context prepended to the current user message. Every piece of script material
 * is fenced as untrusted data; ids from the renderer are resolved against the database here.
 */

import type {
  AppLocale,
  ScriptAiCompactionDto,
  ScriptAiContextDto,
  ScriptAiProposalMode,
  ScriptAiProposalStatus,
  ScriptAiRef,
  ScriptAiReferenceCandidate,
  ScriptAiSkillUse,
  ScriptBlock,
} from '@shared/types'
import type { LocalStore, ScriptCharacterRecord, ScriptCharacterRelationRecord, ScriptRecord, ScriptSceneRecord, StoreFile } from '../data/store'
import type { AiChatMessage } from './ai-client'
import type { SkillCatalogEntry } from './ai-skills'
import { fillPrompt, getScriptAiPrompts } from '@shared/ai/prompts'
import { estimateAiTokens, resolveAiContextWindow, truncateToTokenBudget } from '@shared/ai/tokens'
import { isModelInvocableSkill } from '@shared/types'
import { normalizeStoredBlocks, scriptBlocksRevision } from '@shared/utils/script-blocks'
import { parseJsonObject } from './ai-json'
import { fenceSafe, oneLine, renderSceneBody, SCENE_BODY_BUDGET_CHARS, SCENE_DIGEST_PREFERENCE_PREFIX, SCRIPT_AI_TOOL_NAME } from './ai-prompt'
import { renderSkillUserMessage, wrapSkillBody } from './ai-skills'
import { collectCharacterAppearances } from './character'
import { DomainError } from './errors'
import { getAppLocale } from './locale'
import { requireScript, sortScenes } from './script-access'

const HISTORY_LIMIT = 20
const SCRIPT_INSTRUCTION_PREFERENCE_PREFIX = 'ai.scriptInstruction.'
const SKILL_CATALOG_BUDGET_CHARS = 2000
const OUTLINE_BUDGET_CHARS = 4000
const INSTRUCTION_BUDGET_CHARS = 4000
const CHARACTER_BUDGET_CHARS = 3000
const CHARACTER_DESCRIPTION_CHARS = 200
const CHARACTER_SPEECH_STYLE_CHARS = 140
const RELATIONS_BUDGET_CHARS = 1200
const PROPS_BUDGET_CHARS = 1500
const PROP_DESCRIPTION_CHARS = 120
const SCENES_BUDGET_CHARS = 1500
const STORYBOARDS_BUDGET_CHARS = 1800
const STORYBOARD_DESCRIPTION_CHARS = 80
const REFS_BUDGET_CHARS = 4000
const REF_MIN_CONTENT_CHARS = 40
const MICRO_PRUNE_KEEP_TURNS = 6
const REHYDRATE_SINGLE_SKILL_TOKENS = 5000
const REHYDRATE_TOTAL_SKILL_TOKENS = 25_000

type ScriptAiPromptCopy = ReturnType<typeof getScriptAiPrompts>

export interface ScriptAiHistoryProposal {
  mode: ScriptAiProposalMode
  blockCount: number
  status: ScriptAiProposalStatus
}

export interface ScriptAiHistoryMessage {
  role: 'user' | 'assistant' | 'summary'
  content: string
  skills?: ScriptAiSkillUse[]
  proposal?: ScriptAiHistoryProposal
  /** Older skill bodies were replaced by a short placeholder during L1 micro-pruning. */
  prunedSkills?: boolean
  /** On a summary entry: author-mounted skills that were folded into the checkpoint. */
  mountedSkills?: ScriptAiSkillUse[]
  /** On a summary entry: model-loaded skill handles folded into the checkpoint. */
  calledSkillHandles?: string[]
  /** Marks the message this turn is answering, kept even when it has no text (reference-only turns). */
  current?: boolean
}

export interface BuildAiTurnContextInput {
  state: StoreFile
  scriptId: string
  sceneId: string
  selectionBlockIds: string[]
  refs: ScriptAiRef[]
  history: ScriptAiHistoryMessage[]
  skillCatalog: SkillCatalogEntry[]
}

export interface BuiltAiTurnContext {
  messages: AiChatMessage[]
  manifest: ScriptAiContextDto
}

function scriptInstructionPreferenceKey(scriptId: string): string {
  return `${SCRIPT_INSTRUCTION_PREFERENCE_PREFIX}${scriptId}`
}

/**
 * L1 micro-pruning without a model call: beyond the recent turns, old skill bodies collapse to a
 * placeholder and adjacent assistant replies without proposals merge into one entry.
 */
export function microPruneHistory(entries: ScriptAiHistoryMessage[]): ScriptAiHistoryMessage[] {
  let userCount = 0
  let cutoff = 0
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index]?.role !== 'user')
      continue
    userCount += 1
    if (userCount >= MICRO_PRUNE_KEEP_TURNS) {
      cutoff = index
      break
    }
  }
  if (cutoff <= 0)
    return entries
  const prunedOld: ScriptAiHistoryMessage[] = []
  for (const entry of entries.slice(0, cutoff)) {
    const next: ScriptAiHistoryMessage = { ...entry }
    if (next.role === 'user' && (next.skills?.length ?? 0) > 0)
      next.prunedSkills = true
    if (next.role === 'assistant') {
      const previous = prunedOld.at(-1)
      if (previous && previous.role === 'assistant' && !previous.proposal && !next.proposal) {
        previous.content = [previous.content, next.content]
          .filter(part => part !== '')
          .join('\n\n')
        continue
      }
    }
    prunedOld.push(next)
  }
  return [
    ...prunedOld,
    ...entries.slice(cutoff),
  ]
}

/**
 * Projects stored conversation messages into the history shape the builder renders.
 *
 * Messages that only carry a proposal or only carry skills are kept: the old plain-text filter
 * dropped them, which made the model forget about its own proposals and skill-only commands.
 * The effective compaction checkpoint replaces everything up to its `throughMessageId` with one
 * summary entry, while messages after it stay verbatim. L1 micro-pruning then strips old skill
 * bodies (beyond the recent turns) and merges adjacent old assistant replies without a model call.
 */
export function projectHistory(
  messages: Array<{
    id: string
    role: 'user' | 'assistant'
    content: string
    context?: ScriptAiContextDto
    skills?: ScriptAiSkillUse[]
    proposal?: {
      mode: ScriptAiProposalMode
      blocks: unknown[]
      status: ScriptAiProposalStatus
    }
  }>,
  throughMessageId: string,
  compactions: ScriptAiCompactionDto[] = [],
  limit = HISTORY_LIMIT,
  microPrune = false,
): ScriptAiHistoryMessage[] {
  const index = messages.findIndex(message => message.id === throughMessageId)
  const slice = index >= 0
    ? messages.slice(0, index + 1)
    : messages
  let cutIndex = -1
  let activeCompaction: ScriptAiCompactionDto | null = null
  for (const compaction of compactions) {
    const found = slice.findIndex(message => message.id === compaction.throughMessageId)
    if (found >= 0 && found < slice.length - 1) {
      cutIndex = found
      activeCompaction = compaction
    }
  }
  const scanned = cutIndex >= 0
    ? slice.slice(cutIndex + 1)
    : slice

  const entries: ScriptAiHistoryMessage[] = []
  if (activeCompaction && activeCompaction.summary.trim() !== '') {
    const mountedSkills: ScriptAiSkillUse[] = []
    const calledSkillHandles: string[] = []
    for (const message of slice.slice(0, cutIndex + 1)) {
      if (message.role === 'user' && (message.skills?.length ?? 0) > 0) {
        mountedSkills.push(...(message.skills ?? []))
        continue
      }
      if (message.role === 'assistant') {
        for (const skill of message.context?.calledSkills ?? [])
          calledSkillHandles.push(skill.handle)
      }
    }
    entries.push({
      role: 'summary',
      content: activeCompaction.summary.trim(),
      ...(mountedSkills.length > 0
        ? { mountedSkills }
        : {}),
      ...(calledSkillHandles.length > 0
        ? { calledSkillHandles }
        : {}),
    })
  }

  for (const message of scanned) {
    const current = message.id === throughMessageId
    if (message.role === 'user') {
      const skills = message.skills ?? []
      let content = message.content
      if (content.trim() === '' && skills.length === 0) {
        const refs = message.context?.refs ?? []
        if (refs.length === 0 && !current)
          continue
        content = refs.map(ref => `@${ref.label ?? ref.id}`).join(' ')
      }
      entries.push({
        role: 'user',
        content,
        ...(skills.length > 0
          ? { skills }
          : {}),
        ...(current
          ? { current: true }
          : {}),
      })
      continue
    }
    const content = message.content.trim()
    const proposal = message.proposal
    if (content === '' && !proposal)
      continue
    const entry: ScriptAiHistoryMessage = { role: 'assistant', content }
    if (proposal) {
      entry.proposal = {
        mode: proposal.mode,
        blockCount: proposal.blocks.length,
        status: proposal.status,
      }
    }
    entries.push(entry)
  }

  const summaries = entries.filter(entry => entry.role === 'summary')
  const rest = entries.filter(entry => entry.role !== 'summary')
  const projected = [
    ...summaries,
    ...rest.slice(-limit),
  ]
  return microPrune
    ? microPruneHistory(projected)
    : projected
}

function estimateHistoryEntryTokens(entry: ScriptAiHistoryMessage, copy: ScriptAiPromptCopy): number {
  if (entry.role === 'summary') {
    return estimateAiTokens(fillPrompt(copy.compaction.historySummary, {
      summary: fenceSafe(entry.content),
    }))
  }
  const rendered = renderHistoryEntry(entry, copy)
  return estimateAiTokens(rendered?.content ?? '')
}

export function estimateHistoryPruneSavings(history: ScriptAiHistoryMessage[], locale: AppLocale): number {
  const pruned = microPruneHistory(history)
  if (pruned === history)
    return 0
  const copy = getScriptAiPrompts(locale)
  const before = history.reduce((total, entry) => total + estimateHistoryEntryTokens(entry, copy), 0)
  const after = pruned.reduce((total, entry) => total + estimateHistoryEntryTokens(entry, copy), 0)
  return Math.max(0, before - after)
}

function clipChars(text: string, maxChars: number): { text: string, truncated: boolean } {
  if (text.length <= maxChars)
    return { text, truncated: false }
  return {
    text: text.slice(0, maxChars),
    truncated: true,
  }
}

export function resolveTurnRefs(
  script: ScriptRecord,
  refs: ScriptAiRef[],
  copy: ScriptAiPromptCopy,
): ScriptAiRef[] {
  const scenes = sortScenes(script.scenes)
  const seen = new Set<string>()
  const resolved: ScriptAiRef[] = []
  for (const ref of refs) {
    const key = `${ref.kind}:${ref.id}`
    if (seen.has(key))
      continue
    seen.add(key)
    let label = ''
    switch (ref.kind) {
      case 'scene': {
        const scene = scenes.find(item => item.id === ref.id)
        if (!scene)
          continue
        label = scene.title.trim() || copy.context.unnamedScene
        break
      }
      case 'character': {
        const character = script.characters.find(item => item.id === ref.id)
        if (!character)
          continue
        label = character.name
        break
      }
      case 'prop': {
        const prop = script.props.find(item => item.id === ref.id)
        if (!prop)
          continue
        label = prop.name
        break
      }
      case 'storyboard': {
        const storyboard = script.storyboards.find(item => item.id === ref.id)
        if (!storyboard)
          continue
        label = storyboard.title
        break
      }
      case 'outline': {
        if (!script.outline?.content.trim())
          continue
        if (ref.id !== script.id && ref.id !== 'outline')
          continue
        label = copy.context.refKinds.outline
        break
      }
      default:
        continue
    }
    resolved.push({ kind: ref.kind, id: ref.id, label })
  }
  return resolved
}

export async function listAiReferences(store: LocalStore, scriptId: string): Promise<ScriptAiReferenceCandidate[]> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  const locale = await getAppLocale(store)
  const copy = getScriptAiPrompts(locale)
  const candidates: ScriptAiReferenceCandidate[] = []

  sortScenes(script.scenes).forEach((scene, index) => {
    const label = scene.title.trim() || copy.context.unnamedScene
    const hintParts = [`#${index + 1}`]
    if (scene.location.trim() !== '')
      hintParts.push(scene.location.trim())
    candidates.push({
      kind: 'scene',
      id: scene.id,
      label,
      hint: hintParts.join(' · '),
    })
  })
  for (const character of script.characters) {
    candidates.push({
      kind: 'character',
      id: character.id,
      label: character.name,
      ...(character.description.trim() !== '' || character.speechStyle.trim() !== ''
        ? {
            hint: oneLine(character.description.trim() || character.speechStyle).slice(0, 80),
          }
        : {}),
    })
  }
  for (const prop of script.props) {
    candidates.push({
      kind: 'prop',
      id: prop.id,
      label: prop.name,
      ...(prop.description.trim() !== ''
        ? {
            hint: oneLine(prop.description).slice(0, 80),
          }
        : {}),
    })
  }
  for (const storyboard of script.storyboards) {
    const scene = script.scenes.find(item => item.id === storyboard.sceneId)
    const hintParts = [scene?.title.trim() || copy.context.unnamedScene]
    if (storyboard.description.trim() !== '')
      hintParts.push(oneLine(storyboard.description).slice(0, 60))
    candidates.push({
      kind: 'storyboard',
      id: storyboard.id,
      label: storyboard.title,
      hint: hintParts.join(' · '),
    })
  }
  const outline = script.outline?.content.trim() ?? ''
  if (outline !== '') {
    candidates.push({
      kind: 'outline',
      id: script.id,
      label: copy.context.refKinds.outline,
      hint: oneLine(outline).slice(0, 80),
    })
  }
  return candidates
}

function renderSkillCatalog(skills: SkillCatalogEntry[], copy: ScriptAiPromptCopy): string {
  if (skills.length === 0)
    return ''
  const lines = [
    fillPrompt(copy.skillCatalog.header, { tool: 'invoke_skill' }),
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

function proposalStatusText(status: ScriptAiProposalStatus, copy: ScriptAiPromptCopy): string {
  switch (status) {
    case 'applied':
      return copy.history.statusApplied
    case 'undone':
      return copy.history.statusUndone
    case 'dismissed':
      return copy.history.statusDismissed
    case 'stale':
      return copy.history.statusStale
    default:
      return copy.history.statusPending
  }
}

function proposalNote(proposal: ScriptAiHistoryProposal, copy: ScriptAiPromptCopy): string {
  return fillPrompt(copy.history.proposalNote, {
    mode: proposal.mode === 'append'
      ? copy.history.modeAppend
      : copy.history.modeReplace,
    count: proposal.blockCount,
    status: proposalStatusText(proposal.status, copy),
  })
}

function memorySection(input: {
  state: StoreFile
  script: ScriptRecord
  copy: ScriptAiPromptCopy
}): { text: string, truncated: boolean } {
  const { state, script, copy } = input
  let truncated = false
  const lines: string[] = [copy.memory.header]
  const name = script.name.trim()
  const kind = copy.kinds[script.kind] ?? script.kind
  lines.push(fillPrompt(copy.memory.scriptLine, {
    name: fenceSafe(name),
    kind: fenceSafe(kind),
  }))

  const profile = state.profile
  if (profile) {
    const genre = copy.genres[profile.genre] ?? profile.genre
    if (profile.nickname.trim() !== '') {
      lines.push(fillPrompt(copy.memory.authorLine, {
        nickname: fenceSafe(profile.nickname.trim()),
        genre: fenceSafe(genre),
      }))
    }
    else {
      lines.push(fillPrompt(copy.memory.authorGenreLine, {
        genre: fenceSafe(genre),
      }))
    }
    if (profile.signature.trim() !== '') {
      lines.push(fillPrompt(copy.memory.authorSignatureLine, {
        signature: fenceSafe(profile.signature.trim()),
      }))
    }
  }

  const outline = script.outline?.content.trim() ?? ''
  if (outline !== '') {
    lines.push('', copy.memory.outlineHeader)
    const clipped = clipChars(fenceSafe(outline), OUTLINE_BUDGET_CHARS)
    lines.push(clipped.text)
    if (clipped.truncated) {
      lines.push(copy.memory.outlineTruncated)
      truncated = true
    }
  }

  const fenced = `<untrusted_script_context>\n${lines.join('\n')}\n</untrusted_script_context>`
  const instruction = (state.preferences[scriptInstructionPreferenceKey(script.id)] ?? '').trim()
  if (instruction === '')
    return { text: fenced, truncated }
  const clippedInstruction = clipChars(fenceSafe(instruction), INSTRUCTION_BUDGET_CHARS)
  if (clippedInstruction.truncated)
    truncated = true
  return {
    text: `${fenced}\n\n${copy.memory.instructionHeader}\n${clippedInstruction.text}`,
    truncated,
  }
}

interface DynamicContextResult {
  text: string
  truncated: boolean
  omittedBlocks: number
  refs: ScriptAiRef[]
  scene: ScriptSceneRecord
  blocks: ScriptBlock[]
  selectionBlockIds: string[]
}

function renderRelationLine(
  relation: ScriptCharacterRelationRecord,
  script: ScriptRecord,
  copy: ScriptAiPromptCopy,
): string | null {
  const from = script.characters.find(item => item.id === relation.fromCharacterId)
  const to = script.characters.find(item => item.id === relation.toCharacterId)
  if (!from || !to)
    return null
  const values = {
    from: fenceSafe(from.name),
    to: fenceSafe(to.name),
    relation: fenceSafe(relation.relation),
    note: fenceSafe(oneLine(relation.note)),
  }
  return values.note === ''
    ? fillPrompt(copy.context.characterRelationLineNoNote, values)
    : fillPrompt(copy.context.characterRelationLine, values)
}

function renderCharacterReference(
  character: ScriptCharacterRecord,
  script: ScriptRecord,
  copy: ScriptAiPromptCopy,
): string {
  const lines: string[] = []
  const bio = oneLine(character.description)
  if (bio !== '') {
    lines.push(fillPrompt(copy.context.characterBioLabel, {
      bio: fenceSafe(bio),
    }))
  }
  const speechStyle = oneLine(character.speechStyle)
  if (speechStyle !== '') {
    lines.push(fillPrompt(copy.context.characterSpeechLabel, {
      speechStyle: fenceSafe(speechStyle),
    }))
  }
  const relationLines = script.relations
    .filter(relation => relation.fromCharacterId === character.id || relation.toCharacterId === character.id)
    .map(relation => renderRelationLine(relation, script, copy))
    .filter((line): line is string => line !== null)
  if (relationLines.length > 0) {
    lines.push(copy.context.characterRelationsLabel, ...relationLines)
  }
  const appearances = collectCharacterAppearances(script, character)
  const scenesText = appearances.length === 0
    ? copy.context.characterNoAppearances
    : appearances
        .map(appearance => fillPrompt(copy.context.characterAppearanceItem, {
          number: appearance.sceneNumber,
          title: fenceSafe(appearance.title.trim() || copy.context.unnamedScene),
        }))
        .join(copy.context.characterAppearanceSeparator)
  lines.push(fillPrompt(copy.context.characterAppearancesLabel, { scenes: scenesText }))
  return lines.join('\n')
}

function referenceContent(
  ref: ScriptAiRef,
  script: ScriptRecord,
  scenes: ScriptSceneRecord[],
  copy: ScriptAiPromptCopy,
): string | null {
  switch (ref.kind) {
    case 'scene': {
      const scene = scenes.find(item => item.id === ref.id)
      if (!scene)
        return null
      const index = scenes.indexOf(scene)
      const title = scene.title.trim() || copy.context.unnamedScene
      const header = `#${index + 1} ${title}${scene.location.trim() === ''
        ? ''
        : ` · ${scene.location.trim()}`}`
      const body = normalizeStoredBlocks(scene.blocks)
        .map(block => `${block.type}: ${oneLine(block.text)}`)
        .filter(line => line.trim() !== '')
        .join('\n')
      return body === ''
        ? header
        : `${header}\n${body}`
    }
    case 'character': {
      const character = script.characters.find(item => item.id === ref.id)
      if (!character)
        return null
      return renderCharacterReference(character, script, copy)
    }
    case 'prop': {
      const prop = script.props.find(item => item.id === ref.id)
      if (!prop)
        return null
      return prop.description.trim() || prop.name
    }
    case 'storyboard': {
      const storyboard = script.storyboards.find(item => item.id === ref.id)
      if (!storyboard)
        return null
      const scene = scenes.find(item => item.id === storyboard.sceneId)
      const where = scene
        ? `${scene.title.trim() || copy.context.unnamedScene} · `
        : ''
      const detail = storyboard.description.trim()
      return `${where}${storyboard.title}${detail === ''
        ? ''
        : `：${detail}`}`
    }
    case 'outline':
      return script.outline?.content.trim() ?? null
    default:
      return null
  }
}

function dynamicSection(input: {
  script: ScriptRecord
  scene: ScriptSceneRecord
  selectionBlockIds: string[]
  refs: ScriptAiRef[]
  copy: ScriptAiPromptCopy
  sceneDigest?: string
  sceneBodyBudgetChars?: number
}): DynamicContextResult {
  const { script, scene, copy } = input
  const scenes = sortScenes(script.scenes)
  const sceneIndex = Math.max(0, scenes.findIndex(item => item.id === scene.id))
  const blocks = normalizeStoredBlocks(scene.blocks)
  const selectedIds = new Set(input.selectionBlockIds.filter(id => blocks.some(block => block.id === id)))
  let truncated = false

  const body = renderSceneBody(
    blocks,
    selectedIds,
    copy,
    input.sceneBodyBudgetChars ?? SCENE_BODY_BUDGET_CHARS,
    input.sceneDigest,
  )
  if (body.truncated)
    truncated = true

  const lines: string[] = ['<untrusted_script_context>']
  const title = scene.title.trim() || copy.context.unnamedScene
  lines.push(fillPrompt(copy.context.sceneWithNumber, {
    number: sceneIndex + 1,
    title: fenceSafe(title),
  }))
  if (scene.location.trim() !== '') {
    lines.push(fillPrompt(copy.context.location, {
      location: fenceSafe(scene.location.trim()),
    }))
  }

  if (script.characters.length > 0) {
    lines.push(copy.context.charactersHeader)
    let characterUsed = 0
    for (const character of script.characters) {
      const name = fenceSafe(character.name)
      const rawDescription = oneLine(character.description)
      const rawSpeechStyle = oneLine(character.speechStyle)
      const description = clipChars(fenceSafe(rawDescription), CHARACTER_DESCRIPTION_CHARS)
      const speechStyle = clipChars(fenceSafe(rawSpeechStyle), CHARACTER_SPEECH_STYLE_CHARS)
      const descriptionText = description.text === ''
        ? ''
        : `${description.text}${description.truncated
          ? copy.context.characterDescriptionTruncated
          : ''}`
      const speechStyleText = speechStyle.text === ''
        ? ''
        : `${speechStyle.text}${speechStyle.truncated
          ? copy.context.characterDescriptionTruncated
          : ''}`
      let line = fillPrompt(copy.context.characterLine, { name, id: character.id })
      let hasDetail = false
      if (descriptionText !== '' && speechStyleText !== '') {
        hasDetail = true
        line = fillPrompt(copy.context.characterWithStyle, {
          name,
          id: character.id,
          description: descriptionText,
          speechStyle: speechStyleText,
        })
      }
      else if (descriptionText !== '') {
        hasDetail = true
        line = fillPrompt(copy.context.characterWithDescription, {
          name,
          id: character.id,
          description: descriptionText,
        })
      }
      else if (speechStyleText !== '') {
        hasDetail = true
        line = fillPrompt(copy.context.characterStyleOnly, {
          name,
          id: character.id,
          speechStyle: speechStyleText,
        })
      }
      if (hasDetail) {
        if (characterUsed + line.length + 1 <= CHARACTER_BUDGET_CHARS) {
          characterUsed += line.length + 1
        }
        else {
          truncated = true
          line = fillPrompt(copy.context.characterLine, { name, id: character.id })
        }
      }
      lines.push(line)
    }
  }

  if (script.relations.length > 0) {
    const relationLines: string[] = []
    let relationUsed = 0
    for (const relation of script.relations) {
      const line = renderRelationLine(relation, script, copy)
      if (line === null)
        continue
      if (relationUsed + line.length + 1 > RELATIONS_BUDGET_CHARS) {
        truncated = true
        break
      }
      relationLines.push(line)
      relationUsed += line.length + 1
    }
    if (relationLines.length > 0) {
      lines.push(copy.context.relationsHeader, ...relationLines)
    }
  }

  if (script.props.length > 0) {
    lines.push(copy.context.propsHeader)
    let used = 0
    for (const prop of script.props) {
      const name = fenceSafe(prop.name)
      const description = oneLine(prop.description)
      const clipped = clipChars(fenceSafe(description), PROP_DESCRIPTION_CHARS)
      const line = clipped.text === ''
        ? `- ${name}`
        : fillPrompt(copy.context.propLine, { name, description: clipped.text })
      if (used + line.length + 1 > PROPS_BUDGET_CHARS) {
        truncated = true
        break
      }
      lines.push(line)
      used += line.length + 1
    }
  }

  lines.push('', copy.context.scenesHeader)
  let sceneListUsed = 0
  for (let index = 0; index < scenes.length; index += 1) {
    const item = scenes[index]
    if (!item)
      continue
    const itemTitle = item.title.trim() || copy.context.unnamedScene
    const location = item.location.trim()
    const line = `${fillPrompt(copy.context.sceneListLine, {
      index: index + 1,
      title: fenceSafe(itemTitle),
      location: fenceSafe(location === ''
        ? '—'
        : location),
    })}${item.id === scene.id
      ? copy.context.currentSceneTag
      : ''}`
    if (sceneListUsed + line.length + 1 > SCENES_BUDGET_CHARS) {
      truncated = true
      break
    }
    lines.push(line)
    sceneListUsed += line.length + 1
  }

  const storyboardScenes = [
    scene,
    ...scenes.filter(item => item.id !== scene.id),
  ]
  const storyboardLines: string[] = []
  let storyboardUsed = 0
  let storyboardTruncated = false
  for (const target of storyboardScenes) {
    const shots = script.storyboards
      .filter(shot => shot.sceneId === target.id)
      .sort((left, right) => left.sortOrder - right.sortOrder || left.id.localeCompare(right.id))
    if (shots.length === 0)
      continue
    const targetTitle = target.title.trim() || copy.context.unnamedScene
    const groupHeader = fillPrompt(copy.context.storyboardGroup, {
      sceneTitle: fenceSafe(targetTitle),
    })
    if (storyboardUsed + groupHeader.length + 1 > STORYBOARDS_BUDGET_CHARS) {
      storyboardTruncated = true
      break
    }
    storyboardLines.push(groupHeader)
    storyboardUsed += groupHeader.length + 1
    for (const shot of shots) {
      const description = oneLine(shot.description)
      const clipped = clipChars(fenceSafe(description), STORYBOARD_DESCRIPTION_CHARS)
      const itemText = clipped.text === ''
        ? fenceSafe(shot.title)
        : fillPrompt(copy.context.storyboardItem, {
            title: fenceSafe(shot.title),
            description: clipped.text,
          })
      const line = `  - ${itemText}`
      if (storyboardUsed + line.length + 1 > STORYBOARDS_BUDGET_CHARS) {
        storyboardTruncated = true
        break
      }
      storyboardLines.push(line)
      storyboardUsed += line.length + 1
    }
    if (storyboardTruncated)
      break
  }
  if (storyboardTruncated)
    truncated = true
  if (storyboardLines.length > 0) {
    lines.push('', copy.context.storyboardsHeader)
    lines.push(...storyboardLines)
  }

  const resolvedRefs = resolveTurnRefs(script, input.refs, copy)
  const includedRefs: ScriptAiRef[] = []
  if (resolvedRefs.length > 0) {
    const refLines: string[] = []
    let refUsed = 0
    for (const ref of resolvedRefs) {
      const rawContent = referenceContent(ref, script, scenes, copy)
      if (rawContent === null || rawContent.trim() === '')
        continue
      const label = fenceSafe(ref.label ?? ref.id)
      const kind = copy.context.refKinds[ref.kind] ?? ref.kind
      const prefix = fillPrompt(copy.context.refLine, {
        label,
        kind,
        content: '',
      })
      const remaining = REFS_BUDGET_CHARS - refUsed - prefix.length
      if (remaining < REF_MIN_CONTENT_CHARS) {
        truncated = true
        break
      }
      const clipped = clipChars(fenceSafe(rawContent), remaining)
      if (clipped.truncated)
        truncated = true
      const line = fillPrompt(copy.context.refLine, {
        label,
        kind,
        content: clipped.text,
      })
      refLines.push(line)
      includedRefs.push({ kind: ref.kind, id: ref.id, label: ref.label })
      refUsed += line.length + 1
      if (clipped.truncated)
        break
    }
    if (refLines.length > 0) {
      lines.push('', copy.context.refsHeader)
      lines.push(...refLines)
    }
  }

  lines.push('', copy.context.bodyHeader, body.text)
  if (selectedIds.size > 0)
    lines.push('', copy.context.selectionHint)
  lines.push('</untrusted_script_context>')

  return {
    text: lines.join('\n'),
    truncated,
    omittedBlocks: body.omittedBlocks,
    refs: includedRefs,
    scene,
    blocks,
    selectionBlockIds: [...selectedIds],
  }
}

function renderHistoryEntry(entry: ScriptAiHistoryMessage, copy: ScriptAiPromptCopy): { role: 'user' | 'assistant', content: string } | null {
  if (entry.role === 'summary')
    return null
  if (entry.role === 'user') {
    if (entry.prunedSkills && (entry.skills?.length ?? 0) > 0) {
      const text = entry.content.trim()
      const omitted = entry.skills?.map(skill => fillPrompt(copy.history.skillBodyOmitted, {
        handle: skill.handle || skill.label,
      })) ?? []
      const content = [text, ...omitted]
        .filter(part => part !== '')
        .join('\n\n')
      return content === ''
        ? null
        : { role: 'user', content }
    }
    const content = renderSkillUserMessage(entry.content, entry.skills ?? [])
    if (content.trim() === '') {
      return entry.current === true
        ? { role: 'user', content: '' }
        : null
    }
    return { role: 'user', content }
  }
  const content = entry.content.trim()
  const note = entry.proposal
    ? proposalNote(entry.proposal, copy)
    : ''
  const joined = [content, note]
    .filter(part => part !== '')
    .join('\n\n')
  return joined === ''
    ? null
    : { role: 'assistant', content: joined }
}

function readSceneDigest(preferences: Record<string, string>, scene: ScriptSceneRecord, blocks: ScriptBlock[]): string | undefined {
  const record = parseJsonObject(preferences[`${SCENE_DIGEST_PREFERENCE_PREFIX}${scene.id}`] ?? '')
  if (!record || typeof record.revision !== 'string' || typeof record.text !== 'string' || record.text.trim() === '')
    return undefined
  return record.revision === scriptBlocksRevision(blocks)
    ? record.text
    : undefined
}

interface SkillCandidate {
  handle: string
  label: string
  body: string
  order: number
}

function renderRehydratedSkills(
  summaryEntries: ScriptAiHistoryMessage[],
  activeSkills: ScriptAiSkillUse[],
  skills: StoreFile['skills'],
  copy: ScriptAiPromptCopy,
): string {
  const activeHandles = new Set(activeSkills.map(skill => (skill.handle || skill.label).toLowerCase()))
  const latest = new Map<string, SkillCandidate>()
  let order = 0
  const add = (handle: string, label: string, body: string): void => {
    const trimmedHandle = handle.trim()
    const trimmedBody = body.trim()
    if (trimmedHandle === '' || trimmedBody === '')
      return
    const lower = trimmedHandle.toLowerCase()
    if (activeHandles.has(lower))
      return
    latest.set(lower, {
      handle: trimmedHandle,
      label: label.trim() || trimmedHandle,
      body: trimmedBody,
      order: order++,
    })
  }
  for (const entry of summaryEntries) {
    if (entry.role !== 'summary')
      continue
    for (const skill of entry.mountedSkills ?? [])
      add(skill.handle || skill.label, skill.label, skill.expanded)
    for (const handle of entry.calledSkillHandles ?? []) {
      const skill = skills.find(item => item.handle.toLowerCase() === handle.toLowerCase())
      if (skill && isModelInvocableSkill(skill))
        add(skill.handle, skill.name, skill.content)
    }
  }
  if (latest.size === 0)
    return ''
  const ordered = [
    ...latest.values(),
  ].sort((left, right) => left.order - right.order)
  const kept: string[] = []
  let totalTokens = 0
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const item = ordered[index]
    if (!item)
      continue
    const clipped = truncateToTokenBudget(item.body, REHYDRATE_SINGLE_SKILL_TOKENS).text
    const tokens = estimateAiTokens(clipped)
    if (totalTokens + tokens > REHYDRATE_TOTAL_SKILL_TOKENS)
      break
    totalTokens += tokens
    kept.unshift(wrapSkillBody(item.handle, item.label, clipped))
  }
  if (kept.length === 0)
    return ''
  return `${copy.compaction.rehydratedSkillsHeader}\n${kept.join('\n')}`
}

export class AiContextBuilder {
  private readonly locale: AppLocale
  private readonly model: string
  private readonly windowTokens?: number
  private readonly sceneBodyBudgetChars: number

  constructor(locale: AppLocale, model: string, windowTokens?: number, sceneBodyBudgetChars = SCENE_BODY_BUDGET_CHARS) {
    this.locale = locale
    this.model = model
    this.windowTokens = windowTokens
    this.sceneBodyBudgetChars = sceneBodyBudgetChars
  }

  build(input: BuildAiTurnContextInput): BuiltAiTurnContext {
    const copy = getScriptAiPrompts(this.locale)
    const script = requireScript(input.state, input.scriptId)
    const scenes = sortScenes(script.scenes)
    const scene = scenes.find(item => item.id === input.sceneId)
    if (!scene)
      throw new DomainError('SCRIPT_SCENE_NOT_FOUND')

    const systemText = [
      fillPrompt(copy.system, { tool: SCRIPT_AI_TOOL_NAME }),
      renderSkillCatalog(input.skillCatalog, copy),
    ]
      .filter(part => part !== '')
      .join('\n\n')

    const memory = memorySection({
      state: input.state,
      script,
      copy,
    })

    const sceneDigest = readSceneDigest(
      input.state.preferences,
      scene,
      normalizeStoredBlocks(scene.blocks),
    )

    const dynamic = dynamicSection({
      script,
      scene,
      selectionBlockIds: input.selectionBlockIds,
      refs: input.refs,
      copy,
      sceneBodyBudgetChars: this.sceneBodyBudgetChars,
      ...(sceneDigest
        ? { sceneDigest }
        : {}),
    })

    const summaryEntries = input.history.filter(entry => entry.role === 'summary')
    const regularHistory = input.history.filter(entry => entry.role !== 'summary')
    const renderedHistory: Array<{ role: 'user' | 'assistant', content: string, cacheBreakpoint?: boolean }> = []
    for (const entry of regularHistory) {
      const rendered = renderHistoryEntry(entry, copy)
      if (rendered)
        renderedHistory.push(rendered)
    }
    const summaryTexts = summaryEntries
      .map(entry => entry.content.trim())
      .filter(text => text !== '')
      .map(summary => fillPrompt(copy.compaction.historySummary, {
        summary: fenceSafe(summary),
      }))
    const summaryTokens = summaryTexts.reduce((total, text) => total + estimateAiTokens(text), 0)
    const lastUserEntry = [...regularHistory].reverse().find(entry => entry.role === 'user')
    const rehydratedText = renderRehydratedSkills(
      summaryEntries,
      lastUserEntry?.skills ?? [],
      input.state.skills,
      copy,
    )
    const rehydratedTokens = estimateAiTokens(rehydratedText)

    const currentSkillsTokens = estimateAiTokens(
      (lastUserEntry?.skills ?? [])
        .map(skill => renderSkillUserMessage('', [skill]))
        .join('\n\n'),
    )
    const historyTokensRaw = renderedHistory.reduce(
      (total, entry) => total + estimateAiTokens(entry.content),
      0,
    )
    const historyMessagesTokens = Math.max(0, historyTokensRaw - currentSkillsTokens)

    const currentUserIndex = (() => {
      for (let index = renderedHistory.length - 1; index >= 0; index -= 1) {
        if (renderedHistory[index]?.role === 'user')
          return index
      }
      return -1
    })()

    const messages: AiChatMessage[] = [
      { role: 'system', content: systemText, cacheBreakpoint: true },
      { role: 'system', content: memory.text, cacheBreakpoint: true },
      ...summaryTexts.map(text => ({
        role: 'system' as const,
        content: text,
        cacheBreakpoint: true,
      })),
      ...(rehydratedText !== ''
        ? [
            {
              role: 'system' as const,
              content: rehydratedText,
              cacheBreakpoint: true,
            },
          ]
        : []),
    ]

    if (currentUserIndex >= 0) {
      for (let index = 0; index <= currentUserIndex; index += 1) {
        const entry = renderedHistory[index]
        if (!entry)
          continue
        if (index === currentUserIndex) {
          messages.push({
            role: entry.role,
            content: entry.content === ''
              ? dynamic.text
              : `${dynamic.text}\n\n${entry.content}`,
          })
          continue
        }
        messages.push(index === currentUserIndex - 1
          ? { role: entry.role, content: entry.content, cacheBreakpoint: true }
          : { role: entry.role, content: entry.content })
      }
    }
    else {
      if (renderedHistory.length > 0) {
        const lastIndex = renderedHistory.length - 1
        for (let index = 0; index < renderedHistory.length; index += 1) {
          const entry = renderedHistory[index]
          if (!entry)
            continue
          messages.push(index === lastIndex
            ? { role: entry.role, content: entry.content, cacheBreakpoint: true }
            : { role: entry.role, content: entry.content })
        }
      }
      messages.push({ role: 'user', content: dynamic.text })
    }

    const systemTokens = estimateAiTokens(systemText)
    const memoryTokens = estimateAiTokens(memory.text)
    const contextTokens = estimateAiTokens(dynamic.text)
    const skillsTokens = currentSkillsTokens + rehydratedTokens
    const historyTokens = historyMessagesTokens + summaryTokens
    const totalTokens = systemTokens + memoryTokens + contextTokens + historyTokensRaw + summaryTokens + rehydratedTokens
    const manifest: ScriptAiContextDto = {
      sceneId: scene.id,
      sceneTitle: scene.title,
      selectionBlockIds: dynamic.selectionBlockIds,
      baseRevision: scriptBlocksRevision(dynamic.blocks),
      ...(dynamic.refs.length > 0
        ? { refs: dynamic.refs }
        : {}),
      ...(dynamic.truncated || memory.truncated
        ? { truncated: true }
        : {}),
      ...(dynamic.omittedBlocks > 0
        ? { omittedBlocks: dynamic.omittedBlocks }
        : {}),
      tokens: {
        system: systemTokens,
        memory: memoryTokens,
        context: contextTokens,
        history: historyTokens,
        skills: skillsTokens,
        total: totalTokens,
        window: this.windowTokens ?? resolveAiContextWindow(this.model),
      },
    }

    return { messages, manifest }
  }
}
