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

import type { ScriptBlock, ScriptBlockType, ScriptFormat, ShotType } from '../types/script'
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
  charCount: number
  watermark: string
  format: ScriptFormat
}

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;padding:24px 16px;background:#f3f3f5;color:#18181b;font-family:system-ui,sans-serif;font-size:1rem;line-height:1.9}
.sheet{width:100%;max-width:210mm;margin:0 auto;padding:24mm 22mm;background:#fff;box-shadow:0 18px 48px -28px rgba(10,10,13,.35)}
.sheet+.sheet{margin-top:10mm}
.cover{display:grid;grid-template-rows:auto 1fr auto;min-height:297mm}
.cover-kicker{margin:0;font-size:10pt;font-weight:600;line-height:1;letter-spacing:.42em;color:#71717a}
.cover-rule{width:34mm;height:3px;margin-top:12pt;background:#ffd43a}
.cover-main{align-self:center;padding:0 0 60mm}
.cover-title{margin:0;max-width:150mm;font-size:30pt;font-weight:800;line-height:1.3;letter-spacing:.02em;color:#18181b;word-break:break-word}
.cover-meta{margin:14pt 0 0;font-size:10.5pt;letter-spacing:.06em;color:#52525b}
.cover-bottom{display:flex;justify-content:space-between;gap:12mm;padding-top:6mm;border-top:1px solid #e5e5ea;font-size:9pt;letter-spacing:.08em;color:#a1a1aa}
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
@media print{
  body{padding:0;background:#fff}
  .sheet{max-width:none;margin:0;padding:0;box-shadow:none}
  .sheet+.sheet{margin-top:0}
  .cover{min-height:auto;height:250mm;break-after:page}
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
body.format-american{font-family:"Courier Prime","Courier New",Courier,monospace;font-size:12pt;line-height:1.35;color:#111}
.format-american .sheet{max-width:8.5in;padding:1in 1in 1in 1.5in}
.format-american .cover{min-height:9in}
.format-american .cover-kicker{font-weight:400;letter-spacing:.28em;color:#52525b}
.format-american .cover-rule{margin-right:auto;margin-left:auto;background:#18181b}
.format-american .cover-main{text-align:center}
.format-american .cover-title{max-width:none;font-weight:400;text-transform:uppercase;letter-spacing:.04em}
.format-american .cover-meta{letter-spacing:.06em;text-transform:uppercase}
.format-american .cover-bottom{border-top-color:#d4d4d8;letter-spacing:.04em}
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
  .format-american .cover{height:9in}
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
  const date = formatDate(new Date())
  if (options.format === 'american') {
    const total = options.scenes.length
    const scenesLabel = total === 1
      ? 'scene'
      : 'scenes'
    const counts = `${total} ${scenesLabel} · ${formatCount(options.charCount)} characters`
    return `<article class="sheet cover">
<header class="cover-head">
<p class="cover-kicker">SCREENPLAY</p>
<div class="cover-rule"></div>
</header>
<div class="cover-main">
<h1 class="cover-title">${escapeHtml(options.name)}</h1>
<p class="cover-meta">${counts}</p>
</div>
<footer class="cover-bottom">
<span>${date}</span>
<span>Exported with Lamp</span>
</footer>
</article>`
  }
  const counts = `共 ${options.scenes.length} 场 · ${formatCount(options.charCount)} 字`
  return `<article class="sheet cover">
<header class="cover-head">
<p class="cover-kicker">剧 本</p>
<div class="cover-rule"></div>
</header>
<div class="cover-main">
<h1 class="cover-title">${escapeHtml(options.name)}</h1>
<p class="cover-meta">${counts}</p>
</div>
<footer class="cover-bottom">
<span>${date}</span>
<span>由 Lamp 导出</span>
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

function formatCount(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function formatDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const pick = (type: string): string => parts.find(part => part.type === type)?.value ?? ''
  return `${pick('year')}-${pick('month')}-${pick('day')}`
}
