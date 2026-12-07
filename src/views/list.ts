import { paint, text, type Color, type Frame, type Rect } from "tui"
import type { Row } from "../utils/filter.ts"
import { theme } from "../utils/theme.ts"
import { drawSpans, type Span } from "./draw.ts"

function treeSpans(row: Row, collapsed: ReadonlySet<string>): Span[] {
  const { entry } = row
  const indent = "  ".repeat(entry.depth)
  if (entry.kind === "group") {
    const chevron = collapsed.has(entry.path) ? "▸ " : "▾ "
    return [{ text: `${indent}${chevron}${entry.name}/`, fg: theme.peach, bold: true }]
  }
  return [{ text: `${indent}  ${entry.name}`, fg: theme.text }]
}

/** Full path: parent dim, name bright, matched characters yellow. */
function pathSpans(row: Row): Span[] {
  const { entry, matches = [] } = row
  const nameStart = entry.path.length - entry.name.length
  const spans: Span[] = []
  for (let i = 0; i < entry.path.length; i++) {
    let hit = false
    for (let m = 0; m < matches.length; m++) {
      const range = matches[m]
      if (i >= range[0] && i <= range[1]) {
        hit = true
        break
      }
    }
    const fg: Color = hit ? theme.yellow : i < nameStart ? theme.overlay : theme.text
    const last = spans[spans.length - 1]
    if (last && last.fg === fg && Boolean(last.bold) === hit) {
      last.text += entry.path[i]
    } else {
      spans.push({ text: entry.path[i], fg, bold: hit })
    }
  }
  return spans
}

/** Scrollable left pane: tree mode or flat fuzzy-search results. */
export function drawEntryList(
  frame: Frame,
  rect: Rect,
  rows: readonly Row[],
  collapsed: ReadonlySet<string>,
  flat: boolean,
  selectedIndex: number,
  scrollOffset: number
): void {
  if (rect.rows <= 0 || rect.columns <= 0) return

  if (rows.length === 0) {
    text(frame, rect.x + 2, rect.y, flat ? "no matches" : "(empty)", { fg: theme.overlay }, rect)
    return
  }

  const visibleCount = Math.min(rect.rows, rows.length - scrollOffset)
  for (let i = 0; i < visibleCount; i++) {
    const rowIdx = scrollOffset + i
    const row = rows[rowIdx]
    const y = rect.y + i
    const selected = rowIdx === selectedIndex
    const bg: Color | undefined = selected ? theme.surface0 : undefined

    if (selected) {
      paint(frame, { x: rect.x, y, columns: rect.columns, rows: 1 }, { bg: theme.surface0 })
    }

    const rowClip: Rect = { x: rect.x, y, columns: Math.max(0, rect.columns - 1), rows: 1 }
    const spans: Span[] = [
      { text: selected ? "▌" : " ", fg: theme.lavender },
      ...(flat ? pathSpans(row) : treeSpans(row, collapsed)),
    ]
    drawSpans(frame, rect.x, y, rowClip, spans, bg)
  }
}
