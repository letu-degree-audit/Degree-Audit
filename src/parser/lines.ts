// Group positioned text items into lines.
//
// pdf.js returns items in content-stream order, which for a browser-printed
// page is DOM order, not reading order. Items that share a visual line can
// also sit on slightly different baselines when their fonts differ. This
// stage sorts everything into reading order and merges items into lines.

import type { PageText, PositionedText } from './pdf-text.ts'

/** A visual line of text, in reading order within the document. */
export interface TextLine {
  page: number
  /** Baseline of the leftmost item. */
  y: number
  /** Left edge of the leftmost item. */
  x: number
  /** Right edge of the rightmost item. */
  right: number
  /** Font of the leftmost item. */
  fontName: string
  fontSize: number
  /** Items joined left to right, one space wherever there is a gap. */
  text: string
  /** The constituent items, sorted by x. */
  items: PositionedText[]
}

/**
 * Two items belong to the same line when their baselines differ by less than
 * this fraction of the smaller font size. Body text in the audit export sits
 * on a 9.7pt pitch at 7.5pt with up to ~1.1pt of baseline jitter, so 0.4 is
 * comfortably inside both bounds.
 */
const BASELINE_TOLERANCE = 0.4

/** A gap wider than this fraction of the font size gets a space when joining. */
const GAP_TOLERANCE = 0.1

/**
 * Group every page's items into lines. Returns one flat list in document
 * order (page, then top to bottom), so content that flows across a page
 * break is still contiguous.
 */
export function groupLines(pages: PageText[]): TextLine[] {
  const lines: TextLine[] = []
  for (const page of pages) {
    lines.push(...groupPageLines(page))
  }
  return lines
}

function groupPageLines(page: PageText): TextLine[] {
  const items = page.items
    .filter((item) => item.str.trim().length > 0)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  const groups: PositionedText[][] = []
  let current: PositionedText[] = []

  for (const item of items) {
    const anchor = current[0]
    if (anchor && sameLine(anchor, item)) {
      current.push(item)
    } else {
      if (current.length) groups.push(current)
      current = [item]
    }
  }
  if (current.length) groups.push(current)

  return groups.map((group) => toLine(page.page, group))
}

function sameLine(anchor: PositionedText, item: PositionedText): boolean {
  const tolerance = BASELINE_TOLERANCE * Math.min(anchor.fontSize, item.fontSize)
  return Math.abs(item.y - anchor.y) <= tolerance
}

function toLine(page: number, group: PositionedText[]): TextLine {
  const items = [...group].sort((a, b) => a.x - b.x)
  const first = items[0]

  let text = ''
  let right = -Infinity
  for (const item of items) {
    if (text && item.x - right > GAP_TOLERANCE * item.fontSize) text += ' '
    text += item.str
    right = Math.max(right, item.x + item.width)
  }

  return {
    page,
    y: first.y,
    x: first.x,
    right,
    fontName: first.fontName,
    fontSize: first.fontSize,
    text: text.trim(),
    items,
  }
}
