/**
 * Standalone printable HTML for a script export, used for the .html download and for printToPDF.
 *
 * Rendered from blocks rather than from Markdown: the marker column, dialogue indentation and the
 * rule joining a speaker to their lines only exist in block types, which a Markdown renderer would
 * flatten. The body reuses the editor's type scale and palette so the exported file reads like it
 * came from this app; the watermark is a fixed bottom element, which browsers repeat on print.
 */

import type { ScriptBlock, ScriptBlockType } from '../types/script'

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
}

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;padding:24px 16px;background:#ececef;color:#16161a;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif;font-size:1rem;line-height:1.9}
.sheet{width:100%;max-width:210mm;margin:0 auto;padding:24mm 22mm;background:#fff;box-shadow:0 18px 48px -28px rgba(10,10,13,.35)}
.sheet+.sheet{margin-top:10mm}
.cover{display:grid;grid-template-rows:auto 1fr auto;min-height:297mm}
.cover-kicker{margin:0;font-size:10pt;font-weight:600;line-height:1;letter-spacing:.42em;color:#75757f}
.cover-rule{width:34mm;height:3px;margin-top:12pt;background:#2f6fed}
.cover-main{align-self:center;padding:0 0 60mm}
.cover-title{margin:0;max-width:150mm;font-size:30pt;font-weight:800;line-height:1.3;letter-spacing:.02em;color:#0a0a0d;word-break:break-word}
.cover-meta{margin:14pt 0 0;font-size:10.5pt;letter-spacing:.06em;color:#5b5b66}
.cover-bottom{display:flex;justify-content:space-between;gap:12mm;padding-top:6mm;border-top:1px solid #e6e6ea;font-size:9pt;letter-spacing:.08em;color:#a2a2ad}
.scene{margin:0}
.scene+.scene{margin-top:2rem}
.row{display:flex;align-items:flex-start;gap:.5rem;margin:0}
.row+.row{margin-top:.25rem}
.mark{position:relative;display:flex;flex:none;align-self:stretch;justify-content:center;width:1.25rem}
.mark-inner{display:flex;align-items:center;justify-content:center;height:1.9em}
.glyph{font-size:.8125rem;font-weight:600;color:#2458c8}
.shot .glyph{color:#a2a2ad}
.chip{display:flex;align-items:center;justify-content:center;width:1.25rem;height:1.25rem;border-radius:5px;background:#efeff1;color:#75757f}
.chip svg{display:block}
.row.subtitle .chip{color:#5b5b66}
.row.note .chip{background:#eaf1ff;color:#2458c8}
.text{flex:1;min-width:0;margin:0;color:#16161a}
.text.slugline{font-weight:700;letter-spacing:.06em;color:#0a0a0d;break-after:avoid}
.text.character{font-weight:700;letter-spacing:.08em;color:#0a0a0d;break-after:avoid}
.text.transition{text-align:right;font-weight:600;letter-spacing:.08em;color:#45454f}
.text.sound{color:#5b5b66}
.text.subtitle{font-weight:600;letter-spacing:.04em;color:#2b2b33}
.text.note{color:#75757f}
.row.dialogue{padding-left:2.5rem}
.row.dialogue .mark::before{content:"";position:absolute;left:0;top:-.25rem;bottom:-.25rem;width:2px;background:#c8d8fb}
.row.dialogue.d-start .mark::before{top:0}
.row.dialogue.d-end .mark::before{bottom:0}
.row.dialogue.d-start .mark::after{content:"";position:absolute;left:0;top:.35em;width:1.25rem;height:.55em;border-left:2px solid #c8d8fb;border-bottom:2px solid #c8d8fb;border-bottom-left-radius:7px}
.watermark{position:fixed;right:0;bottom:6mm;left:0;text-align:center;font-size:9pt;letter-spacing:.08em;color:#9a9aa4;pointer-events:none}
@page{size:A4;margin:18mm 20mm}
@media print{
  body{padding:0;background:#fff}
  .sheet{max-width:none;margin:0;padding:0;box-shadow:none}
  .sheet+.sheet{margin-top:0}
  .cover{min-height:auto;height:250mm;break-after:page}
  .watermark{bottom:0}
}
`

export function renderScriptHtml(options: ScriptHtmlOptions): string {
  const body = options.scenes
    .map(scene => renderScene(scene))
    .filter(section => section.length > 0)
    .join('\n')

  const watermark = options.watermark.trim()
  const footer = watermark
    ? `\n<footer class="watermark">${escapeHtml(watermark)}</footer>`
    : ''

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.name)}</title>
<style>${STYLE}</style>
</head>
<body>
${renderCover(options)}
<article class="sheet doc">
${body}
</article>${footer}
</body>
</html>`
}

function renderCover(options: ScriptHtmlOptions): string {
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
<span>${formatDate(new Date())}</span>
<span>由 inksss 导出</span>
</footer>
</article>`
}

function renderScene(scene: ScriptHtmlScene): string {
  const visible = scene.blocks.filter(block => block.text.trim().length > 0)
  if (visible.length === 0) {
    return ''
  }

  const hasHeading = visible.some(block => block.type === 'scene')
  const title = scene.title.trim()

  const rows = visible.map((block, index) => renderRow(block.type, block.text, {
    startsRun: block.type === 'dialogue' && visible[index - 1]?.type !== 'dialogue',
    endsRun: block.type === 'dialogue' && visible[index + 1]?.type !== 'dialogue',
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
}

function renderRow(type: ScriptBlockType, text: string, cue: DialogueCue = {}): string {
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

  return `<div class="${classes.join(' ')}">${renderMarker(type)}<p class="text ${type}">${content}</p></div>`
}

function renderMarker(type: ScriptBlockType): string {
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
