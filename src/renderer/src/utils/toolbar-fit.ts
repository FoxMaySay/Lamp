/**
 * How many items the editor toolbar shows: a pure width calculation with no DOM access.
 *
 * The caller measures widths; this decides how many items fit and whether to show "More formats"
 * and the keyboard hint. When the whole row fits, every item shows; otherwise items are trimmed
 * from the end after reserving room for "More formats".
 */

export interface ToolbarWidths {
  available: number
  label: number
  items: readonly number[]
  more: number
  hint: number
  gap: number
}

export interface ToolbarLayout {
  visible: number
  showMore: boolean
  showHint: boolean
}

export interface ToolbarOptions {
  withLabel: boolean
  withHint: boolean
}

function rowWidth(items: readonly number[], count: number, gap: number): number {
  let total = 0
  for (let index = 0; index < count; index += 1) {
    total += (index === 0
      ? 0
      : gap) + (items[index] ?? 0)
  }
  return total
}

export function layoutToolbar(widths: ToolbarWidths, options: ToolbarOptions): ToolbarLayout {
  const { available, label, items, more, hint, gap } = widths
  const budget = available - (options.withLabel
    ? label + gap
    : 0)

  const all = rowWidth(items, items.length, gap)
  if (items.length > 0 && all <= budget) {
    return {
      visible: items.length,
      showMore: false,
      showHint: options.withHint && all + gap + hint <= budget,
    }
  }

  let visible = 0
  while (visible < items.length && rowWidth(items, visible + 1, gap) + gap + more <= budget) {
    visible += 1
  }

  return { visible, showMore: true, showHint: false }
}
