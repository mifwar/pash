import type { Key } from "tui"

/**
 * Single source of truth for normal-mode key bindings. The help modal
 * and `pash --help` both render from this table; App maps each
 * command to a handler.
 */
export type Command =
  | "down"
  | "up"
  | "pageDown"
  | "pageUp"
  | "top"
  | "bottom"
  | "collapse"
  | "expand"
  | "activate"
  | "reveal"
  | "filter"
  | "insert"
  | "edit"
  | "yankPath"
  | "back"
  | "reload"
  | "help"
  | "quit"

export interface Binding {
  command: Command
  /** Names produced by `keyName`. */
  keys: string[]
  label: string
  description: string
}

export const KEYMAP: Binding[] = [
  { command: "down", keys: ["j", "down"], label: "j / ↓", description: "Move down" },
  { command: "up", keys: ["k", "up"], label: "k / ↑", description: "Move up" },
  {
    command: "pageDown",
    keys: ["ctrl-d", "pagedown"],
    label: "Ctrl-d",
    description: "Half page down",
  },
  { command: "pageUp", keys: ["ctrl-u", "pageup"], label: "Ctrl-u", description: "Half page up" },
  { command: "top", keys: ["g"], label: "g", description: "Jump to top" },
  { command: "bottom", keys: ["G"], label: "G", description: "Jump to bottom" },
  {
    command: "collapse",
    keys: ["h", "left"],
    label: "h / ←",
    description: "Collapse group / jump to parent",
  },
  { command: "expand", keys: ["l", "right"], label: "l / →", description: "Expand group" },
  {
    command: "activate",
    keys: ["enter"],
    label: "Enter",
    description: "Transient-copy password / toggle group",
  },
  { command: "reveal", keys: ["p"], label: "p", description: "Toggle plaintext preview" },
  {
    command: "filter",
    keys: ["/"],
    label: "/",
    description: "Filter (fuzzy; ↑/↓ or Ctrl-n/p to move)",
  },
  {
    command: "insert",
    keys: ["i"],
    label: "i",
    description: "Insert new entry (generate or manual)",
  },
  { command: "edit", keys: ["e"], label: "e", description: "Edit password (keeps metadata)" },
  {
    command: "yankPath",
    keys: ["y"],
    label: "y",
    description: "Copy `pass <path>` (for scripts / AI agents)",
  },
  { command: "back", keys: ["esc"], label: "Esc", description: "Hide preview / clear filter" },
  { command: "reload", keys: ["R"], label: "R", description: "Reload store from disk" },
  { command: "help", keys: ["?"], label: "?", description: "Toggle help" },
  { command: "quit", keys: ["q", "ctrl-c"], label: "q / Ctrl-c", description: "Quit" },
]

/** Normalize a `tui` Key event to the names used in `KEYMAP`. */
export function keyName(key: Key): string {
  if (key.name === "escape") return "esc"
  if (key.name === "char") return key.ctrl ? `ctrl-${key.text.toLowerCase()}` : key.text
  return key.name
}

const byKey = new Map<string, Command>()
for (const b of KEYMAP) {
  for (const k of b.keys) {
    byKey.set(k, b.command)
  }
}

export function commandFor(key: Key): Command | undefined {
  return byKey.get(keyName(key))
}

/**
 * Apply a keystroke (or bracketed paste) to a single-line text field.
 * Returns the new value, or null if the key isn't a text edit.
 */
export function editLine(value: string, key: Key): string | null {
  if (key.name === "backspace" || key.name === "delete") return value.slice(0, -1)
  if (key.name === "paste") {
    const clean = key.text.replace(/[\r\n\x00-\x1f]/g, "")
    return clean ? value + clean : null
  }
  if (key.name === "char" && key.text && !key.ctrl && !key.alt && !/[\x00-\x1f]/.test(key.text)) {
    return value + key.text
  }
  return null
}
