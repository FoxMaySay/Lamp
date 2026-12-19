/**
 * Locale-specific AI prompt copy shared by main-process prompt assembly and renderer seed skills.
 *
 * Prompt text lives in its own locale files under `locales/`, separate from renderer UI bundles,
 * so prompts can be tuned per language without touching interface strings.
 */

import type { AppLocale } from '../types/app'
import en from './locales/en.json'
import zh from './locales/zh.json'

export type ScriptAiDefaultSkillId = 'continue-scene' | 'rewrite-selection' | 'add-dialogue' | 'check-format'

export interface ScriptAiPromptCopy {
  system: string
  continueInstruction: string
  tool: {
    description: string
    mode: string
    blocks: string
    text: string
    characterId: string
  }
  context: {
    emptyLine: string
    emptyBody: string
    omitted: string
    selectionHeader: string
    scene: string
    unnamedScene: string
    location: string
    charactersHeader: string
    bodyHeader: string
    selectionHint: string
    skillsHeader: string
  }
  defaultSkills: Record<ScriptAiDefaultSkillId, string>
}

const PROMPT_BUNDLES: Record<AppLocale, ScriptAiPromptCopy> = {
  zh,
  en,
}

export function getScriptAiPrompts(locale: AppLocale): ScriptAiPromptCopy {
  return PROMPT_BUNDLES[locale]
}

export function fillPrompt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/gu, (match, key: string) => {
    const value = values[key]
    return value === undefined
      ? match
      : String(value)
  })
}
