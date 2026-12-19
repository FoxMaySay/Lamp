/**
 * Locale-specific AI prompt copy shared by main-process prompt assembly and renderer seed skills.
 *
 * Prompt text lives in its own locale files under `locales/`, separate from renderer UI bundles,
 * so prompts can be tuned per language without touching interface strings.
 */

import type { ScriptAiRefKind } from '../types/ai'
import type { AppLocale } from '../types/app'
import type { ScriptKind } from '../types/script'
import type { ProfileGenre } from '../types/settings'
import en from './locales/en.json'
import zh from './locales/zh.json'

export type ScriptAiDefaultSkillId = 'continue-scene' | 'rewrite-selection' | 'add-dialogue' | 'check-format'

export interface DefaultAiSkillPromptCopy {
  label: string
  handle: string
  description: string
  argumentsHint: string
  prompt: string
}

export interface ScriptAiPromptCopy {
  system: string
  continueInstruction: string
  kinds: Record<ScriptKind, string>
  genres: Record<ProfileGenre, string>
  memory: {
    header: string
    scriptLine: string
    authorLine: string
    authorGenreLine: string
    authorSignatureLine: string
    outlineHeader: string
    outlineTruncated: string
    instructionHeader: string
  }
  history: {
    proposalNote: string
    modeAppend: string
    modeReplace: string
    statusPending: string
    statusApplied: string
    statusUndone: string
    statusDismissed: string
    statusStale: string
    skillBodyOmitted: string
  }
  compaction: {
    system: string
    previousHeader: string
    transcriptHeader: string
    instructionsHeader: string
    historySummary: string
    rehydratedSkillsHeader: string
    degradedNote: string
    userLabel: string
    assistantLabel: string
  }
  sceneDigest: {
    system: string
    request: string
  }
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
    sceneWithNumber: string
    unnamedScene: string
    location: string
    charactersHeader: string
    characterLine: string
    characterWithDescription: string
    characterWithStyle: string
    characterStyleOnly: string
    characterDescriptionTruncated: string
    relationsHeader: string
    characterBioLabel: string
    characterSpeechLabel: string
    characterRelationsLabel: string
    characterRelationLine: string
    characterRelationLineNoNote: string
    characterAppearancesLabel: string
    characterAppearanceItem: string
    characterAppearanceSeparator: string
    characterNoAppearances: string
    propsHeader: string
    propLine: string
    storyboardsHeader: string
    storyboardGroup: string
    storyboardItem: string
    scenesHeader: string
    sceneListLine: string
    currentSceneTag: string
    bodyHeader: string
    summaryHeader: string
    summaryLine: string
    refsHeader: string
    refLine: string
    refKinds: Record<ScriptAiRefKind, string>
    selectionHint: string
    sceneDigestHeader: string
  }
  defaultSkills: Record<ScriptAiDefaultSkillId, DefaultAiSkillPromptCopy>
  skillCatalog: {
    header: string
    line: string
  }
  invokeSkill: {
    description: string
    handle: string
    invalid: string
    notFound: string
    alreadyLoaded: string
    budgetExceeded: string
    truncated: string
    stepLimitNote: string
    unknownTool: string
  }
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
