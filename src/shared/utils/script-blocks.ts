/**
 * Bidirectional conversion between body blocks and Markdown.
 *
 * The editor works on blocks while `content` stays the stored representation used by export and
 * legacy data, so both sides convert through these pure functions. Parsed blocks get sequential ids
 * so the same body yields the same keys anywhere; unregistered labels fall back to action text.
 */

import type { AppLocale } from '../types/app'
import type { ScriptBlock, ScriptBlockType, ScriptKind, ScriptSceneHeadingParts } from '../types/script'
import { isShotType } from '../types/script'
import { countScriptChars, normalizeScriptBody } from './script-text'
import { shotFromLabel, shotLabel } from './shots'
import { uuid7 } from './uuid7'

export const SCRIPT_ACTION_MARK = '△'
export const SCRIPT_SHOT_MARK = '▲'
export const SCRIPT_NOTE_MARK = '〔注〕'
export const SCRIPT_SOUND_MARK = '〔音效〕'
export const SCRIPT_SUBTITLE_MARK = '〔字幕〕'
export const SCRIPT_DIALOGUE_MARK = '>'

const SCENE_HEADING_PATTERN = /^(?:\d+[.、]?\s*)?(?:内景|外景|内外景|内\/外景|日景|夜景|INT|EXT|I\/E)/iu
const TRANSITION_PATTERN = /^(?:切至|切到|叠化|溶解至?|淡出至?|淡入|划变|闪回结束|闪回|跳切至?|匹配切|跳跃切|CUT TO|FADE (?:IN|OUT)(?: TO)?|DISSOLVE(?: TO)?|JUMP CUT(?: TO)?|MATCH CUT)/iu
const HEADING_PATTERN = /^#{1,6}[ \t]+/u
const CHARACTER_LINE_PATTERN = /^\*\*([^*\n]+)\*\*[ \t]*$/u
const QUOTE_LINE_PATTERN = /^>[ \t]?/u
const FRONT_MATTER_PATTERN = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/u

const LABELED_PREFIXES: Array<[mark: string, type: ScriptBlockType]> = [
  [SCRIPT_SOUND_MARK, 'sound'],
  ['〔音乐〕', 'sound'],
  ['〔SFX〕', 'sound'],
  [SCRIPT_SUBTITLE_MARK, 'subtitle'],
  ['〔字卡〕', 'subtitle'],
  [SCRIPT_NOTE_MARK, 'note'],
  ['〔注释〕', 'note'],
]

const PARENTHETICAL_LINE_PATTERN = /^[（(][^()（）\n]+[）)]$/u

export function isParentheticalScriptText(text: string): boolean {
  return PARENTHETICAL_LINE_PATTERN.test(text.trim())
}

const BRACKET_OPEN = '（([【{｛［〈《「『〔'
const BRACKET_CLOSE = '）)]】}｝］〉》」』〕'

export interface ScriptBracketSegment {
  text: string
  bracketed: boolean
}

// Bracket segments after a speaker mark are stage directions or inner thoughts, never the name.
export function splitScriptBracketedText(text: string): ScriptBracketSegment[] {
  const segments: ScriptBracketSegment[] = []
  const push = (chunk: string, bracketed: boolean): void => {
    const last = segments[segments.length - 1]
    if (last && last.bracketed === bracketed) {
      last.text += chunk
    }
    else {
      segments.push({ text: chunk, bracketed })
    }
  }
  let depth = 0
  for (const char of text) {
    if (BRACKET_OPEN.includes(char)) {
      depth += 1
      push(char, true)
      continue
    }
    if (BRACKET_CLOSE.includes(char)) {
      depth = Math.max(0, depth - 1)
      push(char, true)
      continue
    }
    push(char, depth > 0)
  }
  return segments
}

export function scriptCharacterName(text: string): string {
  return splitScriptBracketedText(text)
    .filter(segment => !segment.bracketed)
    .map(segment => segment.text)
    .join('')
    .trim()
}

export function createScriptBlock(type: ScriptBlockType, text = '', characterId?: string): ScriptBlock {
  return characterId
    ? {
        id: uuid7(),
        type,
        text,
        characterId,
      }
    : {
        id: uuid7(),
        type,
        text,
      }
}

export function normalizeScriptBlockText(type: ScriptBlockType, raw: string): string {
  const text = raw.replace(/\n(?:[ \t]*\n)+/gu, '\n')
  if (type === 'character') {
    return text.replace(/\n+/gu, ' ').trim()
  }
  return text
}

export function countScriptBlockChars(blocks: ScriptBlock[]): number {
  return blocks.reduce((total, block) => total + countScriptChars(block.text), 0)
}

export function nextScriptBlockType(type: ScriptBlockType): ScriptBlockType {
  if (type === 'character') {
    return 'dialogue'
  }
  if (type === 'dialogue') {
    return 'dialogue'
  }
  return 'action'
}

export function scriptSceneHeadingText(blocks: ScriptBlock[]): string | null {
  const heading = blocks.find(block => block.type === 'scene' && block.text.trim())
  return heading
    ? heading.text.trim()
    : null
}

export interface SceneHeadingPreset {
  zh: string
  en: string
}

export const SCENE_SHOT_PRESET_OPTIONS: readonly SceneHeadingPreset[] = [
  { zh: '内景', en: 'INT.' },
  { zh: '外景', en: 'EXT.' },
  { zh: '内外景', en: 'INT./EXT.' },
]

export const SCENE_TIME_PRESET_OPTIONS: readonly SceneHeadingPreset[] = [
  { zh: '日', en: 'DAY' },
  { zh: '夜', en: 'NIGHT' },
  { zh: '晨', en: 'MORNING' },
  { zh: '黄昏', en: 'DUSK' },
  { zh: '午夜', en: 'MIDNIGHT' },
]

export const SCENE_SHOT_PRESETS: readonly string[] = SCENE_SHOT_PRESET_OPTIONS.map(option => option.zh)
export const SCENE_TIME_PRESETS: readonly string[] = SCENE_TIME_PRESET_OPTIONS.map(option => option.zh)

export interface TransitionPreset {
  zh: string
  en: string
}

export const TRANSITION_PRESET_OPTIONS: readonly TransitionPreset[] = [
  { zh: '切至', en: 'CUT TO' },
  { zh: '淡出至', en: 'FADE OUT TO' },
  { zh: '溶解至', en: 'DISSOLVE TO' },
  { zh: '淡入', en: 'FADE IN' },
  { zh: '淡出', en: 'FADE OUT' },
  { zh: '跳切至', en: 'JUMP CUT TO' },
  { zh: '匹配切', en: 'MATCH CUT' },
  { zh: '跳跃切', en: 'JUMP CUT' },
]

export function sceneHeadingPresets(slot: 'shot' | 'time', locale: AppLocale): readonly string[] {
  const options = slot === 'shot'
    ? SCENE_SHOT_PRESET_OPTIONS
    : SCENE_TIME_PRESET_OPTIONS
  return options.map(option => locale === 'en'
    ? option.en
    : option.zh)
}

export function transitionPresets(locale: AppLocale): readonly string[] {
  return TRANSITION_PRESET_OPTIONS.map(option => locale === 'en'
    ? option.en
    : option.zh)
}

function matchesPreset(options: readonly SceneHeadingPreset[], token: string): boolean {
  const lookup = token.trim().toLowerCase()
  return options.some(option => option.zh.toLowerCase() === lookup || option.en.toLowerCase() === lookup)
}

const DEFAULT_SCENE_TITLE_PATTERN = /^第\s*\d+\s*场$/u

export function defaultSceneTitle(number: number): string {
  return `第 ${number} 场`
}

export function isDefaultSceneTitle(title: string): boolean {
  return DEFAULT_SCENE_TITLE_PATTERN.test(title.trim())
}

export type SceneHeadingParts = ScriptSceneHeadingParts

export type SceneHeadingSlot = keyof SceneHeadingParts

const SCENE_NUMBER_PATTERN = /^(\d+)[.、]?$/u
const SCENE_TITLE_NUMBER_PATTERN = /^(\d+)/u

export function parseSceneHeading(text: string, hint?: SceneHeadingParts | null): SceneHeadingParts {
  const trimmed = text.trim()
  if (hint && composeSceneHeading(hint) === trimmed) {
    return {
      number: hint.number,
      shot: hint.shot,
      place: hint.place,
      time: hint.time,
    }
  }

  if (!trimmed) {
    return {
      number: '',
      shot: '',
      place: '',
      time: '',
    }
  }

  const tokens = trimmed.split(/\s+/u)
  let cursor = 0
  let number = ''

  const numbered = SCENE_NUMBER_PATTERN.exec(tokens[0] ?? '')
  if (numbered) {
    number = numbered[1] ?? ''
    cursor = 1
  }

  let shot = ''
  const head = tokens[cursor] ?? ''
  if (matchesPreset(SCENE_SHOT_PRESET_OPTIONS, head)) {
    shot = head
    cursor += 1
  }

  const tail = tokens[tokens.length - 1] ?? ''
  const hasTime = tokens.length > cursor && matchesPreset(SCENE_TIME_PRESET_OPTIONS, tail)

  return {
    number,
    shot,
    place: tokens.slice(cursor, hasTime
      ? tokens.length - 1
      : tokens.length).join(' '),
    time: hasTime
      ? tail
      : '',
  }
}

export function composeSceneHeading(parts: SceneHeadingParts): string {
  return [
    parts.number,
    parts.shot,
    parts.place,
    parts.time,
  ]
    .map(part => part.trim())
    .filter(Boolean)
    .join(' ')
}

const SCENE_HEADING_SLOTS = ['number', 'shot', 'place', 'time'] as const

export function readSceneHeadingParts(value: unknown): SceneHeadingParts | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const raw = value as Record<string, unknown>
  const parts = {} as SceneHeadingParts
  for (const slot of SCENE_HEADING_SLOTS) {
    const field = raw[slot]
    if (typeof field !== 'string') {
      return null
    }
    parts[slot] = field.replace(/[\r\n]+/gu, ' ').trim()
  }
  return parts
}

export function nextSceneNumber(previousHeading: string | null, fallbackNumber: number): string {
  if (previousHeading === null) {
    return String(Math.max(1, fallbackNumber)).padStart(2, '0')
  }
  const digits = SCENE_TITLE_NUMBER_PATTERN.exec(previousHeading.trim())?.[1]
  if (!digits) {
    return ''
  }
  return String(Number(digits) + 1).padStart(digits.length, '0')
}

function toParagraph(block: ScriptBlock): string {
  const text = normalizeScriptBlockText(block.type, block.text)
  switch (block.type) {
    case 'scene':
      return `## ${text}`
    case 'shot':
      if (block.shot) {
        const badge = `[${shotLabel(block.shot)}]`
        return text
          ? `${SCRIPT_SHOT_MARK} ${badge} ${text}`
          : `${SCRIPT_SHOT_MARK} ${badge}`
      }
      return `${SCRIPT_SHOT_MARK} ${text}`
    case 'action':
      return `${SCRIPT_ACTION_MARK} ${text}`
    case 'character':
      return `**${text}**`
    case 'dialogue':
      return text.split('\n').map(line => `${SCRIPT_DIALOGUE_MARK} ${line}`).join('\n')
    case 'sound':
      return `${SCRIPT_SOUND_MARK} ${text}`
    case 'subtitle':
      return `${SCRIPT_SUBTITLE_MARK} ${text}`
    case 'note':
      return `${SCRIPT_NOTE_MARK} ${text}`
    default:
      return text
  }
}

export function serializeScriptBlocks(blocks: ScriptBlock[]): string {
  const paragraphs = blocks
    .filter(block => block.text.trim().length > 0 || (block.type === 'shot' && Boolean(block.shot)))
    .map(block => ({
      type: block.type,
      text: toParagraph(block),
    }))

  let result = ''
  paragraphs.forEach((paragraph, index) => {
    if (index === 0) {
      result = paragraph.text
      return
    }
    const previous = paragraphs[index - 1]
    const attached = previous?.type === 'character' && paragraph.type === 'dialogue'
    result += `${attached
      ? '\n'
      : '\n\n'}${paragraph.text}`
  })
  return result
}

export function serializeScriptDocument(
  meta: { name: string, kind: ScriptKind },
  scenes: Array<{ title: string, blocks: ScriptBlock[] }>,
): string {
  const sections = scenes
    .map((scene) => {
      const body = serializeScriptBlocks(scene.blocks)
      if (!body) {
        return ''
      }
      const hasHeading = scene.blocks.some(block => block.type === 'scene' && block.text.trim())
      const title = scene.title.trim()
      const heading = hasHeading || !title
        ? ''
        : `## ${title}`
      return [heading, body].filter(Boolean).join('\n\n')
    })
    .filter(section => section.length > 0)

  const header = [
    '---',
    `title: ${meta.name.trim()}`,
    `kind: ${meta.kind}`,
    '---',
  ].join('\n')
  return `${[header, ...sections].join('\n\n')}\n`
}

function stripFrontMatter(content: string): string {
  const matched = FRONT_MATTER_PATTERN.exec(content)
  return matched
    ? content.slice(matched[0].length)
    : content
}

function stripMark(line: string, mark: string): string {
  const rest = line.slice(mark.length)
  return rest.startsWith(' ')
    ? rest.slice(1)
    : rest
}

const RETIRED_BLOCK_TYPES: Readonly<Record<string, ScriptBlockType>> = {
  act: 'scene',
  parenthetical: 'dialogue',
}

export function normalizeStoredBlocks(blocks: ScriptBlock[]): ScriptBlock[] {
  return blocks.map((block) => {
    const retired: ScriptBlockType | undefined = RETIRED_BLOCK_TYPES[String(block.type)]
    const type: ScriptBlockType = retired ?? block.type
    const { shot: shotValue, ...rest } = block
    const shot = type === 'shot' && isShotType(shotValue)
      ? shotValue
      : undefined
    return shot
      ? { ...rest, type, shot }
      : { ...rest, type }
  })
}

export function parseScriptBlocks(content: string): ScriptBlock[] {
  const normalized = stripFrontMatter(normalizeScriptBody(content))
  if (!normalized) {
    return []
  }

  const blocks: ScriptBlock[] = []
  const push = (type: ScriptBlockType, text: string): void => {
    blocks.push({ id: `parsed-${blocks.length}`, type, text })
  }
  const pushQuote = (quoted: string[]): void => {
    const body = quoted.map(line => line.replace(QUOTE_LINE_PATTERN, '')).join('\n').trim()
    push('dialogue', body)
  }

  for (const paragraph of normalized.split(/\n[ \t]*\n/u)) {
    const lines = paragraph.split('\n').filter(line => line.trim().length > 0)
    const first = lines[0]
    if (!first) {
      continue
    }

    const heading = HEADING_PATTERN.exec(first)
    if (heading) {
      const text = [
        first.slice(heading[0].length),
        ...lines.slice(1),
      ].join('\n').trim()
      push('scene', text)
      continue
    }

    const labeled = LABELED_PREFIXES.find(([mark]) => first.startsWith(mark))
    if (labeled) {
      push(labeled[1], [
        stripMark(first, labeled[0]),
        ...lines.slice(1),
      ].join('\n').trim())
      continue
    }

    if (first.startsWith(SCRIPT_SHOT_MARK)) {
      const body = [
        stripMark(first, SCRIPT_SHOT_MARK),
        ...lines.slice(1),
      ].join('\n').trim()
      const close = body.startsWith('[')
        ? body.indexOf(']')
        : -1
      const shot = close > 1
        ? shotFromLabel(body.slice(1, close))
        : null
      if (shot) {
        blocks.push({
          id: `parsed-${blocks.length}`,
          type: 'shot',
          text: body.slice(close + 1).trim(),
          shot,
        })
      }
      else {
        push('shot', body)
      }
      continue
    }

    if (first.startsWith(SCRIPT_ACTION_MARK)) {
      push('action', [
        stripMark(first, SCRIPT_ACTION_MARK),
        ...lines.slice(1),
      ].join('\n').trim())
      continue
    }

    const names: string[] = []
    let cursor = 0
    while (cursor < lines.length) {
      const matched = CHARACTER_LINE_PATTERN.exec(lines[cursor] ?? '')
      if (!matched) {
        break
      }
      names.push((matched[1] ?? '').trim())
      cursor += 1
    }
    if (names.length > 0) {
      for (const name of names) {
        push('character', name)
      }
      const rest = lines.slice(cursor)
      if (rest.length > 0 && rest.every(line => QUOTE_LINE_PATTERN.test(line))) {
        pushQuote(rest)
      }
      else if (rest.length > 0) {
        push('action', rest.join('\n').trim())
      }
      continue
    }

    if (lines.every(line => QUOTE_LINE_PATTERN.test(line))) {
      pushQuote(lines)
      continue
    }

    const rest = lines.slice(1)
    if (rest.length > 0 && rest.every(line => /^\s/u.test(line))) {
      push('character', first.trim())
      for (const line of rest) {
        push('dialogue', line.trim())
      }
      continue
    }

    const joined = lines.join('\n').trim()
    if (SCENE_HEADING_PATTERN.test(first.trimStart())) {
      push('scene', joined)
      continue
    }

    const last = (lines[lines.length - 1] ?? '').trim()
    if (TRANSITION_PATTERN.test(first.trimStart()) || /[：:]$/u.test(last)) {
      push('transition', joined)
      continue
    }

    push('action', joined)
  }

  return blocks
}

export function scriptBlocksRevision(blocks: ScriptBlock[]): string {
  let hash = 0x811C9DC5
  for (const block of blocks) {
    if (block.text.trim() === '') {
      continue
    }
    const line = `${block.id}\u0001${block.type}\u0001${block.shot ?? ''}\u0001${block.text}\n`
    for (let index = 0; index < line.length; index += 1) {
      hash ^= line.charCodeAt(index)
      hash = Math.imul(hash, 0x01000193)
    }
  }
  return (hash >>> 0).toString(36)
}
