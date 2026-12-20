/**
 * Worldview document read and save.
 *
 * A script without a worldview record is not an error: it reads as empty content with a null update
 * time, so the worldview page never has to special-case a fresh script.
 */

import type { ScriptWorldviewDto, ScriptWorldviewUpdateInput } from '@shared/types'
import type { LocalStore } from '../data/store'
import { SCRIPT_WORLDVIEW_MAX_LENGTH } from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { countScriptChars } from '@shared/utils/script-text'
import { requireScript, touchScript } from './script-access'
import { assertScriptBody } from './validation'

export async function getScriptWorldview(store: LocalStore, scriptId: string): Promise<ScriptWorldviewDto> {
  const state = await store.read()
  const script = requireScript(state, scriptId)
  return {
    content: script.worldview?.content ?? '',
    charCount: script.worldview?.contentChars ?? 0,
    updatedAt: script.worldview?.updatedAt ?? null,
  }
}

export async function saveScriptWorldview(
  store: LocalStore,
  scriptId: string,
  input: ScriptWorldviewUpdateInput,
): Promise<ScriptWorldviewDto> {
  const content = assertScriptBody(
    input.content,
    { maxLength: SCRIPT_WORLDVIEW_MAX_LENGTH },
    'worldview',
    'content',
  )
  const contentChars = countScriptChars(content)

  return store.update((state) => {
    const script = requireScript(state, scriptId)
    const now = nowIso()
    script.worldview = { content, contentChars, updatedAt: now }
    touchScript(script, now)
    return {
      content,
      charCount: contentChars,
      updatedAt: now,
    }
  })
}
