import { text, truncate, type Frame, type Rect } from "tui"
import type { PreviewState } from "../preview-cache.ts"
import type { Entry } from "../types/entry.ts"
import type { ParsedEntry } from "../utils/pass.ts"
import { theme } from "../utils/theme.ts"
import { drawDivider, drawSpans, paneContentRect, type Span } from "./draw.ts"

const FRONTMATTER_ORDER = ["login", "user", "username", "email", "url", "otpauth", "notes"]

/** Right pane: non-secret frontmatter by default, full plaintext on `p`. */
export function drawPreview(
  frame: Frame,
  rect: Rect,
  entry: Entry | null,
  groupSize: number,
  preview: PreviewState,
  revealed: boolean
): void {
  if (rect.rows <= 0 || rect.columns <= 0) return
  drawDivider(frame, rect.x, rect.y, rect.rows, revealed ? theme.red : theme.surface1)

  const content = paneContentRect(rect)
  if (!entry || !content) return

  const title: Span[] = []
  if (entry.parent) title.push({ text: `${entry.parent}/`, fg: theme.overlay })
  title.push({
    text: entry.kind === "group" ? `${entry.name}/` : entry.name,
    fg: entry.kind === "group" ? theme.peach : theme.lavender,
    bold: true,
  })
  if (revealed) title.push({ text: " ● plaintext visible", fg: theme.red })
  drawSpans(frame, content.x, content.y, content, title)

  const bodyY = content.y + 2
  if (bodyY >= content.y + content.rows) return

  if (entry.kind === "group") {
    text(
      frame,
      content.x,
      bodyY,
      `${groupSize} ${groupSize === 1 ? "entry" : "entries"}`,
      { fg: theme.subtext },
      content
    )
    return
  }

  switch (preview.status) {
    case "idle":
    case "loading":
      text(frame, content.x, bodyY, "decrypting…", { fg: theme.overlay }, content)
      return
    case "error":
      text(
        frame,
        content.x,
        bodyY,
        truncate(preview.error, content.columns),
        { fg: theme.red },
        content
      )
      return
    case "ready":
      if (revealed) drawPlaintext(frame, content, bodyY, preview.parsed)
      else drawFields(frame, content, bodyY, preview.parsed)
      return
  }
}

function drawFields(frame: Frame, content: Rect, startY: number, parsed: ParsedEntry): void {
  const keys = Object.keys(parsed.frontmatter)
  const rank = (k: string) => {
    const idx = FRONTMATTER_ORDER.indexOf(k)
    return idx < 0 ? FRONTMATTER_ORDER.length : idx
  }
  keys.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))

  const rows: [string, string, `#${string}`][] = keys.map((k) => [
    k,
    parsed.frontmatter[k],
    theme.text,
  ])
  if (parsed.password) {
    rows.push(["password", `••••••••  ${parsed.password.length} chars`, theme.overlay])
  }
  if (rows.length === 0) {
    text(frame, content.x, startY, "(empty entry)", { fg: theme.overlay }, content)
    return
  }

  let maxKeyLen = 0
  for (const r of rows) {
    if (r[0].length > maxKeyLen) maxKeyLen = r[0].length
  }
  const labelWidth = maxKeyLen + 2

  for (let i = 0; i < rows.length; i++) {
    const y = startY + i
    if (y >= content.y + content.rows) break
    const [key, value, fg] = rows[i]
    drawSpans(frame, content.x, y, content, [
      { text: key.padEnd(labelWidth), fg: theme.overlay },
      { text: value, fg },
    ])
  }
}

function drawPlaintext(frame: Frame, content: Rect, startY: number, parsed: ParsedEntry): void {
  const lines = parsed.body.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const y = startY + i
    if (y >= content.y + content.rows) break
    const line = lines[i]
    const isPassword = line === parsed.password
    const fg = isPassword ? theme.red : line.startsWith("#") ? theme.subtext : theme.text
    text(frame, content.x, y, truncate(line, content.columns), { fg, bold: isPassword }, content)
  }
}
