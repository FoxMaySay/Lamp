/**
 * Script export: pick scenes in stored order, then render Markdown or printable HTML.
 *
 * Both formats read the same block source as the editor; a scene that only has legacy `content` is
 * parsed into blocks first, so the exported document never falls back to the old indented style.
 * Storyboards are a separate view and stay out of the body.
 */

import type {
  ScriptBlock,
  ScriptExportDto,
  ScriptExportInput,
  ScriptFormat,
  ScriptKind,
} from '@shared/types'
import type { LocalStore } from '../data/store'
import {
  DEFAULT_SCRIPT_KIND,
  isScriptFormat,
  isScriptKind,
  SCRIPT_WATERMARK_MAX_LENGTH,
} from '@shared/types'
import {
  normalizeStoredBlocks,
  parseScriptBlocks,
  serializeScriptDocument,
} from '@shared/utils/script-blocks'
import { defaultScriptCoverRole, resolveScriptCoverDefaults, SCRIPT_COVER_DEFAULT_AUTHOR } from '@shared/utils/script-cover'
import { renderScriptHtml } from '@shared/utils/script-export-html'
import { DomainError } from './errors'
import { getAppLocale } from './locale'
import { requireScript, sortScenes } from './script-access'

export async function getScriptExport(
  store: LocalStore,
  scriptId: string,
  input: ScriptExportInput,
): Promise<ScriptExportDto> {
  if (input.format !== 'markdown' && input.format !== 'html') {
    throw new DomainError('INVALID_SCRIPT_EXPORT_FORMAT', { param: 'format' })
  }

  const state = await store.read()
  const script = requireScript(state, scriptId)
  const wanted = input.sceneIds.length > 0
    ? new Set(input.sceneIds)
    : null

  const scenes = sortScenes(script.scenes)
    .filter(scene => !wanted || wanted.has(scene.id))
    .map(scene => ({
      title: scene.title,
      blocks: normalizeStoredBlocks(scene.blocks.length > 0
        ? scene.blocks
        : parseScriptBlocks(scene.content)) as ScriptBlock[],
    }))
    .filter(scene => scene.blocks.some(
      block => block.text.trim().length > 0 || (block.type === 'shot' && Boolean(block.shot)),
    ))

  if (scenes.length === 0) {
    throw new DomainError('SCRIPT_EXPORT_EMPTY')
  }

  if (input.format === 'html') {
    const watermark = input.watermark.trim().slice(0, SCRIPT_WATERMARK_MAX_LENGTH)
    const format: ScriptFormat = isScriptFormat(input.scriptFormat)
      ? input.scriptFormat
      : 'chinese'
    const cover = script.cover ?? resolveScriptCoverDefaults({
      name: script.name,
      createdAt: script.createdAt,
      role: defaultScriptCoverRole(await getAppLocale(store)),
      author: state.profile?.nickname.trim() || SCRIPT_COVER_DEFAULT_AUTHOR,
    })
    return {
      format: 'html',
      name: script.name,
      sceneCount: scenes.length,
      html: renderScriptHtml({
        name: script.name,
        scenes,
        watermark,
        format,
        cover,
      }),
    }
  }

  const kind: ScriptKind = isScriptKind(script.kind)
    ? script.kind
    : DEFAULT_SCRIPT_KIND

  return {
    format: 'markdown',
    name: script.name,
    sceneCount: scenes.length,
    markdown: serializeScriptDocument({ name: script.name, kind }, scenes),
  }
}
