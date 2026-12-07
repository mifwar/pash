import { homedir } from "node:os"
import { text, truncate, widthOf, type Color, type Frame, type Rect } from "tui"
import type { Toast, ViewMode } from "../types/entry.ts"
import { theme } from "../utils/theme.ts"
import { drawSpans, type Span } from "./draw.ts"

export interface PromptDisplay {
  label: string
  color: Color
  value: string
  active: boolean
}

const HOME_DIR = homedir()

const HINTS: Record<ViewMode, readonly (readonly [string, string])[]> = {
  normal: [
    ["j/k", "move"],
    ["⏎", "copy"],
    ["p", "reveal"],
    ["/", "filter"],
    ["i", "insert"],
    ["e", "edit"],
    ["y", "copy path"],
    ["R", "reload"],
    ["?", "help"],
    ["q", "quit"],
  ],
  filter: [
    ["↑/↓", "move"],
    ["⏎", "apply"],
    ["Esc", "clear"],
  ],
  insert: [
    ["Tab", "mode"],
    ["j/k", "rule"],
    ["Space / ←→", "change"],
    ["⏎", "next / create"],
    ["Esc", "back / cancel"],
  ],
  edit: [
    ["⏎", "save"],
    ["Esc", "cancel"],
  ],
  help: [["? / Esc", "close help"]],
}

export function drawLoading(frame: Frame, rect: Rect): void {
  if (rect.rows < 2 || rect.columns < 2) return
  text(frame, rect.x + 1, rect.y + 1, "Loading store…", { fg: theme.overlay }, rect)
}

export function drawEmptyStore(frame: Frame, rect: Rect, storeRoot: string): void {
  if (rect.rows < 4 || rect.columns < 2) return
  drawSpans(frame, rect.x + 1, rect.y + 1, rect, [
    { text: "No entries in ", fg: theme.overlay },
    { text: storeRoot, fg: theme.lavender },
    { text: ".", fg: theme.overlay },
  ])
  text(
    frame,
    rect.x + 1,
    rect.y + 2,
    "Set $PASSWORD_STORE_DIR or run `pass init <gpg-id>`.",
    { fg: theme.overlay, dim: true },
    rect
  )
  text(frame, rect.x + 1, rect.y + 4, "Press q to quit.", { fg: theme.overlay }, rect)
}

/** Top line: app name + store path on the left, status or error on the right. */
export function drawHeader(
  frame: Frame,
  rect: Rect,
  storePath: string,
  status: string,
  error: string | null
): void {
  if (rect.rows <= 0 || rect.columns <= 2) return
  const shown = storePath.startsWith(HOME_DIR) ? "~" + storePath.slice(HOME_DIR.length) : storePath

  const rightText = error ?? status
  const rightX = Math.max(rect.x + 1, rect.x + rect.columns - 1 - widthOf(rightText))

  const leftClip: Rect = {
    x: rect.x + 1,
    y: rect.y,
    columns: Math.max(0, rightX - (rect.x + 1) - 1),
    rows: 1,
  }
  if (leftClip.columns > 0) {
    drawSpans(frame, leftClip.x, rect.y, leftClip, [
      { text: "pash", fg: theme.lavender, bold: true },
      { text: ` ${shown}`, fg: theme.overlay },
    ])
  }

  const rightClip: Rect = {
    x: rightX,
    y: rect.y,
    columns: Math.max(0, rect.x + rect.columns - 1 - rightX),
    rows: 1,
  }
  if (rightClip.columns > 0) {
    text(
      frame,
      rightX,
      rect.y,
      truncate(rightText, rightClip.columns),
      { fg: error ? theme.red : theme.overlay },
      rightClip
    )
  }
}

/** Bottom two lines: prompt + toast on row 1, per-mode key hints on row 2. */
export function drawFooter(
  frame: Frame,
  promptRect: Rect,
  helpRect: Rect,
  mode: ViewMode,
  prompt: PromptDisplay | null,
  toast: Toast | null
): void {
  if (promptRect.rows > 0 && promptRect.columns > 2) {
    let toastStart = promptRect.x + promptRect.columns - 1
    if (toast) {
      const icon = toast.kind === "success" ? "✓" : toast.kind === "error" ? "✗" : "•"
      const color =
        toast.kind === "success" ? theme.green : toast.kind === "error" ? theme.red : theme.blue
      const shownToast = truncate(`${icon} ${toast.text}`, Math.max(0, promptRect.columns - 2))
      toastStart = Math.max(
        promptRect.x + 1,
        promptRect.x + promptRect.columns - 1 - widthOf(shownToast)
      )
      text(frame, toastStart, promptRect.y, shownToast, { fg: color }, promptRect)
    }

    if (prompt) {
      const promptClip: Rect = {
        x: promptRect.x + 1,
        y: promptRect.y,
        columns: Math.max(0, toastStart - (promptRect.x + 1) - (toast ? 2 : 0)),
        rows: 1,
      }
      if (promptClip.columns > 0) {
        const spans: Span[] = [
          { text: `${prompt.label} `, fg: prompt.color, bold: true },
          { text: prompt.value, fg: theme.yellow },
        ]
        if (prompt.active) spans.push({ text: "▌", fg: theme.yellow })
        drawSpans(frame, promptClip.x, promptRect.y, promptClip, spans)
      }
    }
  }

  if (helpRect.rows > 0 && helpRect.columns > 2) {
    const clip: Rect = { x: helpRect.x + 1, y: helpRect.y, columns: helpRect.columns - 2, rows: 1 }
    const hints = HINTS[mode]
    let x = clip.x
    for (let i = 0; i < hints.length && x < clip.x + clip.columns; i++) {
      if (i > 0) x = text(frame, x, helpRect.y, " · ", { fg: theme.overlay }, clip)
      x = text(frame, x, helpRect.y, hints[i][0], { fg: theme.lavender }, clip)
      x = text(frame, x, helpRect.y, ` ${hints[i][1]}`, { fg: theme.overlay }, clip)
    }
  }
}
