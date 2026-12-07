import type { Key } from "tui"
import { editLine, keyName } from "./keymap.ts"
import {
  DEFAULT_PASSWORD_RULES,
  PASSWORD_TOGGLES,
  adjustPasswordLength,
  togglePasswordRule,
  type PasswordRules,
} from "./utils/password.ts"

export type InsertMethod = "generate" | "manual"

export interface InsertState {
  step: "path" | "method"
  path: string
  method: InsertMethod
  /** 0 = length, 1..PASSWORD_TOGGLES.length = toggles, last = custom exclude chars. */
  ruleIndex: number
  rules: PasswordRules
  manualPassword: string
  showManualPassword: boolean
}

export type InsertAction =
  | { type: "path"; value: string }
  | { type: "step"; step: InsertState["step"] }
  | { type: "toggle-method" }
  | { type: "move-rule"; delta: number }
  | { type: "length"; delta: number }
  | { type: "toggle-rule" }
  | { type: "exclude-chars"; value: string }
  | { type: "manual-password"; value: string }
  | { type: "toggle-visibility" }

export type InsertKeyEffect =
  | { type: "none" }
  | { type: "cancel" }
  | { type: "submit" }
  | { type: "error"; message: string }

export const initialInsertState: InsertState = {
  step: "path",
  path: "",
  method: "generate",
  ruleIndex: 0,
  rules: DEFAULT_PASSWORD_RULES,
  manualPassword: "",
  showManualPassword: false,
}

export const EXCLUDE_ROW_INDEX = 1 + PASSWORD_TOGGLES.length
export const RULE_ROW_COUNT = EXCLUDE_ROW_INDEX + 1

export function insertReducer(state: InsertState, action: InsertAction): InsertState {
  switch (action.type) {
    case "path":
      return { ...state, path: action.value }
    case "step":
      return { ...state, step: action.step }
    case "toggle-method":
      return { ...state, method: state.method === "generate" ? "manual" : "generate" }
    case "move-rule": {
      const ruleIndex = Math.min(RULE_ROW_COUNT - 1, Math.max(0, state.ruleIndex + action.delta))
      return ruleIndex === state.ruleIndex ? state : { ...state, ruleIndex }
    }
    case "length": {
      const rules = adjustPasswordLength(state.rules, action.delta)
      return rules === state.rules ? state : { ...state, rules }
    }
    case "toggle-rule": {
      const toggle = PASSWORD_TOGGLES[state.ruleIndex - 1]
      if (!toggle) return state
      const rules = togglePasswordRule(state.rules, toggle.key)
      return rules === state.rules ? state : { ...state, rules }
    }
    case "exclude-chars":
      return { ...state, rules: { ...state.rules, excludeChars: action.value } }
    case "manual-password":
      return { ...state, manualPassword: action.value }
    case "toggle-visibility":
      return { ...state, showManualPassword: !state.showManualPassword }
  }
}

/** Pure key transition for the insert wizard. Returns next state plus any side-effect intent. */
export function stepInsertKey(
  state: InsertState,
  key: Key,
  hasEntry: (path: string) => boolean
): { state: InsertState; effect: InsertKeyEffect } {
  const name = keyName(key)
  const none: InsertKeyEffect = { type: "none" }

  if (state.step === "path") {
    if (name === "esc") return { state, effect: { type: "cancel" } }
    if (name === "enter") {
      const path = state.path.trim()
      if (!path || /\s/.test(path)) {
        return {
          state,
          effect: { type: "error", message: "Path must be non-empty with no whitespace" },
        }
      }
      if (hasEntry(path)) {
        return {
          state,
          effect: { type: "error", message: `${path} already exists (press e to edit)` },
        }
      }
      const next = insertReducer(insertReducer(state, { type: "path", value: path }), {
        type: "step",
        step: "method",
      })
      return { state: next, effect: none }
    }
    const value = editLine(state.path, key)
    return {
      state: value !== null ? insertReducer(state, { type: "path", value }) : state,
      effect: none,
    }
  }

  if (name === "esc")
    return { state: insertReducer(state, { type: "step", step: "path" }), effect: none }
  if (name === "tab")
    return { state: insertReducer(state, { type: "toggle-method" }), effect: none }
  if (name === "enter") return { state, effect: { type: "submit" } }

  if (state.method === "generate") {
    if (state.ruleIndex === EXCLUDE_ROW_INDEX) {
      if (name === "up")
        return { state: insertReducer(state, { type: "move-rule", delta: -1 }), effect: none }
      const value = editLine(state.rules.excludeChars, key)
      return {
        state: value !== null ? insertReducer(state, { type: "exclude-chars", value }) : state,
        effect: none,
      }
    }
    if (name === "down" || name === "j") {
      return { state: insertReducer(state, { type: "move-rule", delta: 1 }), effect: none }
    }
    if (name === "up" || name === "k") {
      return { state: insertReducer(state, { type: "move-rule", delta: -1 }), effect: none }
    }
    if (state.ruleIndex === 0) {
      let delta = 0
      if (name === "left" || name === "h" || name === "-") delta = -1
      else if (name === "right" || name === "l" || name === "+" || name === "=") delta = 1
      else if (name === "H") delta = -4
      else if (name === "L") delta = 4
      return {
        state: delta !== 0 ? insertReducer(state, { type: "length", delta }) : state,
        effect: none,
      }
    }
    if (name === " " || name === "left" || name === "right" || name === "h" || name === "l") {
      return { state: insertReducer(state, { type: "toggle-rule" }), effect: none }
    }
    return { state, effect: none }
  }

  if (name === "ctrl-r")
    return { state: insertReducer(state, { type: "toggle-visibility" }), effect: none }
  const value = editLine(state.manualPassword, key)
  return {
    state: value !== null ? insertReducer(state, { type: "manual-password", value }) : state,
    effect: none,
  }
}
