/**
 * Heuristic Markdown detection for inspiration notes.
 *
 * Plain prose stays plain text; a note that uses common Markdown markers is rendered through the
 * shared markdown-it pipeline instead.
 */

const MARKDOWN_SIGNALS: RegExp[] = [
  /^ {0,3}#{1,6}\s+\S/m,
  /^ {0,3}>\s?\S/m,
  /^ {0,3}[-*+]\s+\S/m,
  /^ {0,3}\d+[.)]\s+\S/m,
  /^ {0,3}(?:```|~~~)/m,
  /`[^`\n]+`/,
  /\*\*[^*\n]+\*\*/,
  /__[^_\n]+__/,
  /~~[^~\n]+~~/,
  /!?\[[^\]\n]*\]\([^)\n]+\)/,
  /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/m,
  /^ {0,3}\|.+\|\s*$/m,
]

export function isMarkdownContent(source: string): boolean {
  return MARKDOWN_SIGNALS.some(pattern => pattern.test(source))
}
