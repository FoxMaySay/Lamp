/**
 * Renders Markdown in source-mapped blocks for note and task previews.
 *
 * Task previews recover blank lines from nested token ranges because container ranges can consume
 * trailing blank lines. The lazy renderer keeps pasted HTML inert and treats source breaks as line breaks.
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

function isBlankLine(line: string): boolean {
  return /^\s*(?:>\s*)*$/u.test(line)
}

function isContainer(token: Token): boolean {
  return token.type === 'bullet_list_open'
    || token.type === 'ordered_list_open'
    || token.type === 'blockquote_open'
    || token.type === 'list_item_open'
}

function spaceNestedBlocks(block: Token[], lines: string[], TokenType: typeof Token): { tokens: Token[], end: number } {
  const tokens: Token[] = []
  let end = block[0]?.map?.[0] ?? 0

  for (const token of block) {
    if (token.map && token.type !== 'inline') {
      const [start, stop] = token.map
      if (start > end && !token.hidden) {
        const gap = lines.slice(end, start).filter(isBlankLine).length
        if (gap > 0 && token.type === 'list_item_open') {
          token.attrSet('style', `margin-block-start:${gap}lh`)
        }
        else if (gap > 0) {
          const spacer = new TokenType('html_block', '', 0)
          spacer.content = `<div class="md-blank" aria-hidden="true" style="height:${gap}lh"></div>`
          tokens.push(spacer)
        }
      }
      const consumed = isContainer(token)
        ? start + Number(token.type === 'list_item_open')
        : stop
      end = Math.max(end, consumed)
    }
    tokens.push(token)
  }

  return { tokens, end }
}

export async function renderMarkdownBlocks(source: string, preserveSourceSpacing = false): Promise<string> {
  if (source.trim() === '') {
    return ''
  }

  const md = await getRenderer()
  const lines = source.split(/\r\n?|\n/u)
  const TokenType = preserveSourceSpacing
    ? new md.core.State(source, md, {}).Token
    : undefined
  const parts: string[] = []
  let block: Token[] = []
  let line = 0
  let nextLine = 0

  const flush = (): void => {
    if (block.length === 0) {
      return
    }
    if (TokenType && block[0] && isContainer(block[0])) {
      const spaced = spaceNestedBlocks(block, lines, TokenType)
      block = spaced.tokens
      nextLine = spaced.end
    }
    parts.push(`<div class="${BLOCK_CLASS}" data-source-line="${line}">${md.renderer.render(block, md.options, {})}</div>`)
    block = []
  }

  const flushGap = (blockEnd: number): void => {
    while (nextLine < blockEnd) {
      if (!preserveSourceSpacing || isBlankLine(lines[nextLine] ?? '')) {
        parts.push(`<div class="md-blank" data-source-line="${nextLine}" aria-hidden="true"></div>`)
      }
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
  flushGap(lines.length)

  return parts.join('')
}
