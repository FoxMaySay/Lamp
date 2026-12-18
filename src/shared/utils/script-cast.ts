/**
 * Per-scene cast: which characters appear in a scene and how many dialogue lines each one speaks.
 *
 * A character line opens a speaker and the dialogue blocks after it belong to that speaker unless a
 * block already carries its own `characterId`. Any other block type closes the speaker, mirroring
 * the editor's grouping; the roster totals these per-scene counts so both sides share one rule.
 */

import type { ScriptBlock, ScriptCharacterRosterEntry } from '../types/script'

export function summarizeScriptSceneCast(
  blocks: ScriptBlock[],
  cardNames: ReadonlyMap<string, string>,
): ScriptCharacterRosterEntry[] {
  const byName = new Map<string, ScriptCharacterRosterEntry>()
  let speaker: { name: string, characterId: string | null } | null = null

  const resolve = (name: string, characterId: string | null): ScriptCharacterRosterEntry => {
    const existing = byName.get(name)
    if (existing) {
      if (!existing.characterId && characterId) {
        existing.characterId = characterId
      }
      return existing
    }
    const entry: ScriptCharacterRosterEntry = { name, characterId, dialogueCount: 0 }
    byName.set(name, entry)
    return entry
  }

  for (const block of blocks) {
    if (block.type === 'character') {
      const name = block.text.trim()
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

  return [
    ...byName.values(),
  ].sort((a, b) =>
    b.dialogueCount - a.dialogueCount || a.name.localeCompare(b.name, 'zh'),
  )
}
