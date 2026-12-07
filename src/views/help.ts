import { text, truncate, type Frame, type Rect } from "tui"
import { KEYMAP } from "../keymap.ts"
import { theme } from "../utils/theme.ts"
import { drawSpans } from "./draw.ts"

const HELP_NOTES = [
  "Passwords stay masked until you press p; the divider turns red while one is visible.",
  "Copy goes through passc + tc, so secrets never enter clipboard history.",
]

/** Full keybinding reference, shown in place of the body. */
export function drawHelpModal(frame: Frame, rect: Rect): void {
  if (rect.rows <= 0 || rect.columns <= 4) return
  const inner: Rect = { x: rect.x + 2, y: rect.y, columns: rect.columns - 4, rows: rect.rows }

  text(frame, inner.x, inner.y, "Keys", { fg: theme.lavender, bold: true }, inner)

  const notesFit = inner.rows >= Math.ceil(KEYMAP.length / 2) + 1 + HELP_NOTES.length + 1
  const rowsAvailable = Math.max(0, inner.rows - 1 - (notesFit ? HELP_NOTES.length + 1 : 0))
  const perColumn = KEYMAP.length <= rowsAvailable ? KEYMAP.length : Math.ceil(KEYMAP.length / 2)
  const columns = [KEYMAP.slice(0, perColumn), KEYMAP.slice(perColumn)].filter((c) => c.length > 0)

  const colWidth = Math.max(1, Math.floor(inner.columns / columns.length))
  for (let c = 0; c < columns.length; c++) {
    const col = columns[c]
    const colX = inner.x + c * colWidth
    const colClip: Rect = {
      x: colX,
      y: inner.y + 1,
      columns: Math.max(0, colWidth - 2),
      rows: rowsAvailable,
    }
    for (let r = 0; r < Math.min(col.length, rowsAvailable); r++) {
      const binding = col[r]
      drawSpans(frame, colX, inner.y + 1 + r, colClip, [
        { text: binding.label.padEnd(13), fg: theme.yellow },
        { text: binding.description, fg: theme.subtext },
      ])
    }
  }

  if (notesFit) {
    const noteStart = inner.y + 1 + Math.min(perColumn, rowsAvailable) + 1
    for (let i = 0; i < HELP_NOTES.length; i++) {
      const y = noteStart + i
      if (y >= inner.y + inner.rows) break
      text(frame, inner.x, y, truncate(HELP_NOTES[i], inner.columns), { fg: theme.overlay }, inner)
    }
  }
}
