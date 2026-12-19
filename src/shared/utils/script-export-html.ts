/**
 * Standalone printable HTML for a script export, used for the .html download and for printToPDF.
 *
 * Rendered from blocks rather than from Markdown: the marker column, dialogue indentation and the
 * rule joining a speaker to their lines only exist in block types, which a Markdown renderer would
 * flatten. The Chinese layout reuses the editor's type scale and palette; the American layout
 * follows the reference US/UK screenplay presentation (Letter, 12pt Courier, 1.5in left margin,
 * bold uppercase sluglines/cues/transitions, centered cue over a centered dialogue column with
 * italic centered parentheticals). The watermark is a fixed bottom element repeated on print.
 */

import type { ScriptBlock, ScriptBlockType, ScriptCoverDto, ScriptFormat, ShotType } from '../types/script'
import { isParentheticalScriptText } from './script-blocks'
import { shotLabel } from './shots'

const BLOCK_ICON: Partial<Record<ScriptBlockType, string>> = {
  sound: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  subtitle: '<rect width="18" height="14" x="3" y="5" rx="2" ry="2"/><path d="M7 15h4m4 0h2M7 11h2m4 0h4"/>',
  note: '<path d="M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z"/><path d="M15 3v5a1 1 0 0 0 1 1h5"/>',
}

const BLOCK_GLYPH: Partial<Record<ScriptBlockType, string>> = {
  action: '△',
  shot: '▲',
}

const BLANK_MARKER: ReadonlySet<ScriptBlockType> = new Set<ScriptBlockType>(['character', 'dialogue'])

export interface ScriptHtmlScene {
  title: string
  blocks: ScriptBlock[]
}

export interface ScriptHtmlOptions {
  name: string
  scenes: ScriptHtmlScene[]
  watermark: string
  format: ScriptFormat
  cover: ScriptCoverDto
}

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;padding:24px 16px;background:#f3f3f5;color:#18181b;font-family:system-ui,sans-serif;font-size:1rem;line-height:1.9}
.sheet{width:100%;max-width:210mm;margin:0 auto;padding:24mm 22mm;background:#fff;box-shadow:0 18px 48px -28px rgba(10,10,13,.35)}
.sheet+.sheet{margin-top:10mm}
.cover{display:flex;flex-direction:column;min-height:297mm;page:cover}
.sheet.cover{padding:20mm 16mm 14mm}
.cover-main{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:9mm;padding-bottom:10mm;text-align:center}
.cover-title-line{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;margin:0}
.cover-title{max-width:100%;margin:0;font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;font-size:20pt;font-weight:600;line-height:1.2;letter-spacing:-.01em;color:#18181b;word-break:break-word}
.cover-identity{display:flex;flex-direction:column;align-items:center;gap:1.2mm;margin:0}
.cover-role{margin:0;font-family:system-ui,sans-serif;font-size:10pt;line-height:1;letter-spacing:.04em;color:rgba(24,24,27,.75)}
.cover-author{margin:0;font-family:Georgia,"Times New Roman",serif;font-size:14.5pt;line-height:1.2;color:#18181b}
.cover-footer{display:flex;flex-direction:column;gap:2.5mm;margin:0}
.cover-date{margin:0;font-family:Georgia,"Times New Roman",serif;font-size:10.5pt;font-style:italic;line-height:1.4;letter-spacing:.03em;color:#71717a}
.cover-bottom{display:flex;align-items:baseline;justify-content:space-between;gap:6mm;margin:0}
.cover-contact{margin:0;font-family:Georgia,"Times New Roman",serif;font-size:10.5pt;font-style:italic;line-height:1.4;color:rgba(24,24,27,.75)}
.cover-draft{margin:0;font-family:Georgia,"Times New Roman",serif;font-size:10pt;font-style:italic;line-height:1.4;letter-spacing:.02em;color:#71717a;text-align:right;white-space:nowrap}
.scene{margin:0}
.scene+.scene{margin-top:2rem}
.row{display:flex;align-items:flex-start;gap:.5rem;margin:0}
.row+.row{margin-top:.25rem}
.mark{position:relative;display:flex;flex:none;align-self:stretch;justify-content:center;width:1.25rem}
.mark-inner{display:flex;align-items:center;justify-content:center;height:1.9em}
.glyph{font-size:.8125rem;font-weight:600;color:#8a6500}
.shot .glyph{color:#a1a1aa}
.chip{display:flex;align-items:center;justify-content:center;width:1.25rem;height:1.25rem;border-radius:5px;background:#f0f0f2;color:#71717a}
.chip svg{display:block}
.row.subtitle .chip{color:#52525b}
.row.note .chip{background:#fff2c8;color:#5c4300}
.shot-chip{display:inline-flex;align-items:center;margin-right:.4em;padding:0 .45em;border:1px solid #ffe08a;border-radius:6px;background:#fff2c8;font-size:.78em;font-weight:600;line-height:1.7;letter-spacing:.04em;color:#5c4300;vertical-align:.05em}
.text{flex:1;min-width:0;margin:0;color:#18181b}
.text.slugline{font-weight:700;letter-spacing:.06em;color:#18181b;break-after:avoid}
.text.character{font-weight:700;letter-spacing:.08em;color:#18181b;break-after:avoid}
.text.transition{text-align:right;font-weight:600;letter-spacing:.08em;color:#52525b}
.text.sound{color:#52525b}
.text.subtitle{font-weight:600;letter-spacing:.04em;color:#3f3f46}
.text.note{color:#71717a}
.row.dialogue{padding-left:2.5rem}
.row.dialogue .mark::before{content:"";position:absolute;left:0;top:-.25rem;bottom:-.25rem;width:2px;background:#f1d77a}
.row.dialogue.d-start .mark::before{top:0}
.row.dialogue.d-end .mark::before{bottom:0}
.row.dialogue.d-start .mark::after{content:"";position:absolute;left:0;top:.35em;width:1.25rem;height:.55em;border-left:2px solid #f1d77a;border-bottom:2px solid #f1d77a;border-bottom-left-radius:7px}
.watermark{position:fixed;right:0;bottom:6mm;left:0;text-align:center;font-size:9pt;letter-spacing:.08em;color:#a1a1aa;pointer-events:none}
@page{size:A4;margin:18mm 20mm}
@page cover{size:A4;margin:14mm 16mm 12mm}
@media print{
  body{padding:0;background:#fff}
  .sheet{max-width:none;margin:0;padding:0;box-shadow:none}
  .sheet+.sheet{margin-top:0}
  .sheet.cover{padding:0}
  .cover{min-height:auto;height:268mm;break-after:page}
  .watermark{bottom:0}
}
`

/*
 * US/UK spec screenplay layout: Letter page with 1.5in left and 1in other margins, 12pt Courier
 * body, no gutter markers, bold all-caps sluglines / character cues / transitions, centered
 * character cues over a centered dialogue column (dialogue 21% inset each side), italic centered
 * parentheticals, one blank line between elements except within a cue/parenthetical/dialogue block.
 */
const AMERICAN_STYLE = `
@page{size:letter;margin:1in 1in 1in 1.5in}
@page cover-letter{size:letter;margin:.75in .75in .75in 1in}
body.format-american{font-family:"Courier Prime","Courier New",Courier,monospace;font-size:12pt;line-height:1.35;color:#111}
.format-american .sheet{max-width:8.5in;padding:1in 1in 1in 1.5in}
.format-american .cover{min-height:9in;page:cover-letter}
.format-american .mark{display:none}
.format-american .row{display:block;margin:0}
.format-american .row+.row{margin-top:1em}
.format-american .scene+.scene{margin-top:2em}
.format-american .row.character+.row.dialogue,.format-american .row.character+.row.parenthetical,.format-american .row.parenthetical+.row.parenthetical,.format-american .row.parenthetical+.row.dialogue,.format-american .row.dialogue+.row.dialogue{margin-top:0}
.format-american .text{margin:0;color:#111;font-weight:400;letter-spacing:normal}
.format-american .text.slugline{margin-bottom:0;font-weight:700;letter-spacing:.02em;text-transform:uppercase}
.format-american .row.character{text-align:center}
.format-american .text.character{font-weight:700;letter-spacing:normal;text-align:center;text-transform:uppercase}
.format-american .row.dialogue{padding-right:21%;padding-left:21%;text-align:center}
.format-american .text.dialogue{text-align:center}
.format-american .row.parenthetical{padding-right:21%;padding-left:21%;text-align:center}
.format-american .text.parenthetical{font-style:italic;text-align:center}
.format-american .text.transition{font-weight:700;letter-spacing:normal;color:#111;text-align:right;text-transform:uppercase}
.format-american .text.sound,.format-american .text.note{color:#52525b;font-style:italic}
.format-american .text.subtitle{font-weight:400;letter-spacing:normal;color:#111;text-transform:uppercase}
.format-american .shot-chip{border:0;background:none;color:#52525b;font-family:inherit;font-size:1em;font-weight:400;letter-spacing:normal;text-transform:uppercase}
@media print{
  .format-american .sheet{max-width:none;padding:0}
  .format-american .cover{height:9.4in}
}
`

export function renderScriptHtml(options: ScriptHtmlOptions): string {
  const american = options.format === 'american'
  const body = options.scenes
    .map(scene => renderScene(scene, american))
    .filter(section => section.length > 0)
    .join('\n')

  const watermark = options.watermark.trim()
  const footer = watermark
    ? `\n<footer class="watermark">${escapeHtml(watermark)}</footer>`
    : ''
  const style = american
    ? `${STYLE}${AMERICAN_STYLE}`
    : STYLE
  const lang = american
    ? 'en'
    : 'zh-CN'

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.name)}</title>
<style>${style}</style>
</head>
<body class="format-${options.format}">
${renderCover(options)}
<article class="sheet doc">
${body}
</article>${footer}
</body>
</html>`
}

function renderCover(options: ScriptHtmlOptions): string {
  const { cover } = options
  const titleLine = cover.title
    ? `<h1 class="cover-title">${escapeHtml(cover.title)}</h1>`
    : ''
  const identity = [
    cover.role
      ? `<p class="cover-role">${escapeHtml(cover.role)}</p>`
      : '',
    cover.author
      ? `<p class="cover-author">${escapeHtml(cover.author)}</p>`
      : '',
  ].join('')
  const contact = cover.contact.trim()
  const draft = cover.draft.trim()
  const bottomRow = contact || draft
    ? `<div class="cover-bottom">${contact
      ? `<p class="cover-contact">${escapeHtml(contact)}</p>`
      : ''}${draft
      ? `<p class="cover-draft">${escapeHtml(draft)}</p>`
      : ''}</div>`
    : ''
  return `<article class="sheet cover">
<div class="cover-main">
${titleLine
  ? `<div class="cover-title-line">${titleLine}</div>`
  : ''}
${identity
  ? `<div class="cover-identity">${identity}</div>`
  : ''}
</div>
<footer class="cover-footer">
${cover.date
  ? `<p class="cover-date">${escapeHtml(cover.date)}</p>`
  : ''}
${bottomRow}
</footer>
</article>`
}

type ScriptRowType = ScriptBlockType | 'parenthetical'

function renderScene(scene: ScriptHtmlScene, american: boolean): string {
  const visible = scene.blocks.filter(
    block => block.text.trim().length > 0 || (block.type === 'shot' && Boolean(block.shot)),
  )
  if (visible.length === 0) {
    return ''
  }

  const hasHeading = visible.some(block => block.type === 'scene')
  const title = scene.title.trim()
  const types = visible.map<ScriptRowType>(block =>
    american && block.type === 'dialogue' && isParentheticalScriptText(block.text)
      ? 'parenthetical'
      : block.type,
  )
  const rows = visible.map((block, index) => renderRow(types[index] ?? block.type, block.text, {
    startsRun: types[index] === 'dialogue' && types[index - 1] !== 'dialogue',
    endsRun: types[index] === 'dialogue' && types[index + 1] !== 'dialogue',
    shot: block.type === 'shot'
      ? block.shot
      : undefined,
  }))

  const slugline = hasHeading || !title
    ? ''
    : renderRow('scene', title)

  const lines = [
    slugline,
    ...rows,
  ].filter(Boolean).join('\n')

  return `<section class="scene">\n${lines}\n</section>`
}

interface DialogueCue {
  startsRun?: boolean
  endsRun?: boolean
  shot?: ShotType
}

function renderRow(type: ScriptRowType, text: string, cue: DialogueCue = {}): string {
  const classes = [
    'row',
    type,
  ]
  if (cue.startsRun) {
    classes.push('d-start')
  }
  if (cue.endsRun) {
    classes.push('d-end')
  }

  const content = escapeHtml(text.trim()).replace(/\n/gu, '<br>')

  if (type === 'scene') {
    return `<div class="${classes.join(' ')}"><h2 class="text slugline">${content}</h2></div>`
  }

  const badge = cue.shot
    ? `<span class="shot-chip">${escapeHtml(shotLabel(cue.shot))}</span>`
    : ''
  return `<div class="${classes.join(' ')}">${renderMarker(type)}<p class="text ${type}">${badge}${content}</p></div>`
}

function renderMarker(type: ScriptRowType): string {
  if (type === 'parenthetical') {
    return ''
  }
  const icon = BLOCK_ICON[type]
  if (icon) {
    return `<span class="mark" aria-hidden="true"><span class="mark-inner"><span class="chip"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">${icon}</svg></span></span></span>`
  }

  const glyph = BLOCK_GLYPH[type]
  if (glyph) {
    return `<span class="mark" aria-hidden="true"><span class="mark-inner glyph">${glyph}</span></span>`
  }

  return BLANK_MARKER.has(type)
    ? '<span class="mark" aria-hidden="true"></span>'
    : ''
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
}
