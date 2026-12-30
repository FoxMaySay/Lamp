/**
 * Markdown → HTML, one wrapper element per top-level block, each carrying its 0-based source line.
 *
 * That mapping is how a click on rendered text puts the caret back on the matching line of the raw
 * source. markdown-it is loaded on demand because Markdown only appears in a few fields; `html:
 * false` keeps pasted markup inert and `breaks: true` matches short, line-broken writing.
 */

import type { MarkdownIt, RendererRule, Token } from 'markdown-it'

const BLOCK_CLASS = 'md-block'

let instance: Promise<MarkdownIt> | null = null

function getRenderer(): Promise<MarkdownIt> {
  instance ??= import('markdown-it').then(({ default: MarkdownItFactory }) => {
    const md = new MarkdownItFactory({
      html: false,
      linkify: true,
      breaks: true,
      typographer: false,
    })

    const defaultLinkOpen: RendererRule = md.renderer.rules.link_open
      ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
    md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
      const token = tokens[idx]
      if (token && /^https?:\/\//iu.test(String(token.attrGet('href') ?? ''))) {
        token.attrSet('target', '_blank')
        token.attrSet('rel', 'noopener noreferrer')
      }
      return defaultLinkOpen(tokens, idx, options, env, self)
    }

    return md
  })
  return instance
}

export async function renderMarkdownBlocks(source: string): Promise<string> {
  if (source.trim() === '') {
    return ''
  }

  const md = await getRenderer()
  const parts: string[] = []
  let block: Token[] = []
  let line = 0
  let nextLine = 0

  const flush = (): void => {
    if (block.length === 0) {
      return
    }
    parts.push(`<div class="${BLOCK_CLASS}" data-source-line="${line}">${md.renderer.render(block, md.options, {})}</div>`)
    block = []
  }

  const flushGap = (blockEnd: number): void => {
    while (nextLine < blockEnd) {
      parts.push(`<div class="md-blank" data-source-line="${nextLine}"></div>`)
      nextLine += 1
    }
  }

  const tokens = md.parse(source, {})
  for (const token of tokens) {
    if (token.level === 0 && token.nesting !== -1) {
      const start = token.map?.[0] ?? 0
      flush()
      flushGap(start)
      line = start
      nextLine = token.map?.[1] ?? start
    }
    block.push(token)
  }
  flush()
  flushGap(source.split('\n').length)

  return parts.join('')
}
