/**
 * Story outline read and save.
 *
 * A script without an outline record is not an error: it reads as empty content with a null update
 * time, so the outline page never has to special-case a fresh script.
 */

import type { ScriptOutlineDto, ScriptOutlineUpdateInput } from '@shared/types'
import type { LocalStore } from '../data/store'
import { SCRIPT_OUTLINE_MAX_LENGTH } from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { countScriptChars } from '@shared/utils/script-text'
import { requireScript, touchScript } from './script-access'
import { assertScriptBody } from './validation'

export async function getScriptOutline(store: LocalStore, scriptId: string): Promise<ScriptOutlineDto> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  return {
    content: script.outline?.content ?? '',
    charCount: script.outline?.contentChars ?? 0,
    updatedAt: script.outline?.updatedAt ?? null,
  }
}

export async function saveScriptOutline(
  store: LocalStore,
  scriptId: string,
  input: ScriptOutlineUpdateInput,
): Promise<ScriptOutlineDto> {
  const content = assertScriptBody(
    input.content,
    { maxLength: SCRIPT_OUTLINE_MAX_LENGTH },
    'outline',
    'content',
  )
  const contentChars = countScriptChars(content)

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const now = nowIso()
    script.outline = { content, contentChars, updatedAt: now }
    touchScript(script, now)
    return {
      content,
      charCount: contentChars,
      updatedAt: now,
    }
  })
}
