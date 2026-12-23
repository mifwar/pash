import { text, type Color, type Frame, type Rect } from "tui"
import { EXCLUDE_ROW_INDEX, type InsertState } from "../insert-state.ts"
import { PASSWORD_TOGGLES } from "../utils/password.ts"
import { theme } from "../utils/theme.ts"
import { drawDivider, drawSpans, paneContentRect, type Span } from "./draw.ts"

/** Right pane wizard for inserting a new entry. */
export function drawInsertPanel(frame: Frame, rect: Rect, state: InsertState): void {
  if (rect.rows <= 0 || rect.columns <= 0) return

  const plaintextVisible =
    state.step === "method" && state.method === "manual" && state.showManualPassword
  drawDivider(frame, rect.x, rect.y, rect.rows, plaintextVisible ? theme.red : theme.green)

  const content = paneContentRect(rect)
  if (!content) return

  const title: Span[] = [{ text: "New entry", fg: theme.green, bold: true }]
  if (state.step === "method") title.push({ text: ` ${state.path}`, fg: theme.lavender })
  if (plaintextVisible) title.push({ text: " ● plaintext visible", fg: theme.red })
  drawSpans(frame, content.x, content.y, content, title)

  const y = content.y + 2
  if (y >= content.y + content.rows) return

  if (state.step === "path") {
    drawSpans(frame, content.x, y, content, [
      { text: "Path ", fg: theme.overlay },
      { text: "❯ ", fg: theme.green },
      { text: state.path, fg: theme.yellow },
      { text: "▌", fg: theme.yellow },
    ])
    if (y + 2 < content.y + content.rows) {
      text(
        frame,
        content.x,
        y + 2,
        "e.g. email/work or cloud/aws/prod",
        { fg: theme.overlay, dim: true },
        content
      )
    }
    if (y + 4 < content.y + content.rows) {
      text(
        frame,
        content.x,
        y + 4,
        "Press Enter to choose auto-generate or manual password.",
        { fg: theme.overlay, dim: true },
        content
      )
    }
    return
  }

  // Mode selector
  const genActive = state.method === "generate"
  let mx = text(frame, content.x, y, "Mode".padEnd(10), { fg: theme.overlay }, content)
  mx = text(
    frame,
    mx,
    y,
    " Auto-generate ",
    genActive ? { fg: theme.green, bg: theme.surface0, bold: true } : { fg: theme.overlay },
    content
  )
  mx = text(frame, mx, y, "  ", {}, content)
  mx = text(
    frame,
    mx,
    y,
    " Manual ",
    !genActive ? { fg: theme.peach, bg: theme.surface0, bold: true } : { fg: theme.overlay },
    content
  )
  text(frame, mx, y, "  (Tab)", { fg: theme.overlay, dim: true }, content)

  const bodyY = y + 2
  if (bodyY >= content.y + content.rows) return

  if (state.method === "generate") {
    drawGenerateRules(frame, content, bodyY, state)
  } else {
    drawManualInput(frame, content, bodyY, state.manualPassword, state.showManualPassword)
  }
}

function drawGenerateRules(frame: Frame, content: Rect, startY: number, state: InsertState): void {
  const excludeFocused = state.ruleIndex === EXCLUDE_ROW_INDEX
  const ruleRows: { label: string; value: string; hint: string }[] = [
    {
      label: "Length",
      value: `◀ ${String(state.rules.length).padStart(2)} ▶`,
      hint: "←/→ ±1 · H/L ±4",
    },
    ...PASSWORD_TOGGLES.map((t) => ({
      label: t.label,
      value: state.rules[t.key] ? "[x]" : "[ ]",
      hint: t.hint,
    })),
    {
      label: "Exclude",
      value: excludeFocused ? `${state.rules.excludeChars}▌` : state.rules.excludeChars || "(none)",
      hint: excludeFocused ? "type chars · ↑/↓ move" : "custom chars to omit",
    },
  ]

  for (let i = 0; i < ruleRows.length; i++) {
    const rowY = startY + i
    if (rowY >= content.y + content.rows) break
    const row = ruleRows[i]
    const focused = i === state.ruleIndex
    const bg: Color | undefined = focused ? theme.surface0 : undefined
    drawSpans(
      frame,
      content.x,
      rowY,
      content,
      [
        { text: focused ? "▌ " : "  ", fg: theme.green },
        { text: row.label.padEnd(16), fg: focused ? theme.text : theme.subtext, bold: focused },
        { text: row.value, fg: focused ? theme.yellow : theme.lavender, bold: focused },
        { text: `  ${row.hint} `, fg: theme.overlay },
      ],
      bg
    )
  }
}

function drawManualInput(
  frame: Frame,
  content: Rect,
  startY: number,
  password: string,
  visible: boolean
): void {
  const shown = visible ? password : "•".repeat(password.length)
  drawSpans(frame, content.x, startY, content, [
    { text: "Password ", fg: theme.overlay },
    { text: "❯ ", fg: theme.green },
    { text: shown, fg: visible ? theme.red : theme.yellow },
    { text: "▌", fg: theme.yellow },
  ])
  if (startY + 2 < content.y + content.rows) {
    text(
      frame,
      content.x,
      startY + 2,
      `Type or paste your password. Ctrl-r to ${visible ? "hide" : "show"}.`,
      { fg: theme.overlay, dim: true },
      content
    )
  }
}
