/**
 * Per-scene cast: which characters appear in a scene and how many dialogue lines each one speaks.
 *
 * A character line opens a speaker and the dialogue blocks after it belong to that speaker unless a
 * block already carries its own `characterId`. Any other block type closes the speaker, mirroring
 * the editor's grouping; the roster totals these per-scene counts so both sides share one rule.
 */

import type { ScriptBlock, ScriptCharacterRosterEntry } from '../types/script'
import { scriptCharacterName } from './script-blocks'

export function summarizeScriptSceneCast(
  blocks: ScriptBlock[],
  cardNames: ReadonlyMap<string, string>,
): ScriptCharacterRosterEntry[] {
  const entries: ScriptCharacterRosterEntry[] = []
  const byId = new Map<string, ScriptCharacterRosterEntry>()
  const byName = new Map<string, ScriptCharacterRosterEntry>()
  let speaker: { name: string, characterId: string | null } | null = null

  const resolve = (name: string, characterId: string | null): ScriptCharacterRosterEntry => {
    let existing = characterId
      ? byId.get(characterId)
      : undefined
    if (!existing) {
      const named = byName.get(name)
      if (named && (!characterId || !named.characterId || named.characterId === characterId)) {
        existing = named
      }
    }
    if (existing) {
      if (characterId) {
        existing.characterId = characterId
        byId.set(characterId, existing)
      }
      if (!byName.has(name)) {
        byName.set(name, existing)
      }
      return existing
    }
    const entry: ScriptCharacterRosterEntry = { name, characterId, dialogueCount: 0 }
    if (characterId) {
      byId.set(characterId, entry)
    }
    byName.set(name, entry)
    entries.push(entry)
    return entry
  }

  for (const block of blocks) {
    if (block.type === 'character') {
      const name = scriptCharacterName(block.text)
      speaker = name
        ? { name, characterId: block.characterId ?? null }
        : null
      if (speaker) {
        resolve(speaker.name, speaker.characterId)
      }
      continue
    }

    if (block.type === 'dialogue') {
      const name = (block.characterId
        ? cardNames.get(block.characterId)
        : undefined) ?? speaker?.name
      if (!name) {
        continue
      }
      resolve(name, block.characterId ?? speaker?.characterId ?? null).dialogueCount += 1
      continue
    }

    speaker = null
  }

  return entries.sort((a, b) =>
    b.dialogueCount - a.dialogueCount || a.name.localeCompare(b.name, 'zh'),
  )
}
