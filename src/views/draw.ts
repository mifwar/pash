import { text, truncate, widthOf, type Color, type Frame, type Rect, type StyleInput } from "tui"

export interface Span {
  text: string
  fg?: Color
  bold?: boolean
  dim?: boolean
}

export function drawDivider(frame: Frame, x: number, y: number, rows: number, color: Color): void {
  const style = frame.styles.style({ fg: color })
  for (let row = 0; row < rows; row++) {
    text(frame, x, y + row, "│", style)
  }
}

/** Right-pane content rect inside a 1-col divider + 2-col left padding. */
export function paneContentRect(rect: Rect): Rect | null {
  if (rect.rows <= 0 || rect.columns <= 3) return null
  return { x: rect.x + 3, y: rect.y, columns: rect.columns - 3, rows: rect.rows }
}

/** Draw styled spans sequentially on one line, clipping to `clip` with optional shared `bg`. */
export function drawSpans(
  frame: Frame,
  x: number,
  y: number,
  clip: Rect,
  spans: readonly Span[],
  bg?: Color
): number {
  let cursor = x
  const rightEdge = clip.x + clip.columns
  for (let i = 0; i < spans.length; i++) {
    const room = rightEdge - cursor
    if (room <= 0) break
    const span = spans[i]
    const shown = widthOf(span.text) > room ? truncate(span.text, room) : span.text
    const style: StyleInput = {}
    if (span.fg !== undefined) style.fg = span.fg
    if (bg !== undefined) style.bg = bg
    if (span.bold) style.bold = true
    if (span.dim) style.dim = true
    cursor = text(frame, cursor, y, shown, style, clip)
  }
  return cursor
}
