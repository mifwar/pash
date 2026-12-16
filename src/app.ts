import { split, type Frame, type Key } from "tui"
import {
  initialInsertState,
  stepInsertKey,
  type InsertMethod,
  type InsertState,
} from "./insert-state.ts"
import { commandFor, editLine, keyName, type Command } from "./keymap.ts"
import { PreviewCache } from "./preview-cache.ts"
import { initialState, isHidden, reducer, type Action, type State } from "./state.ts"
import type { Entry, StoreLoadResult, Toast } from "./types/entry.ts"
import { copyText, resolvePassc, transientCopy, type CopyResult } from "./utils/clipboard.ts"
import { searchEntries, type Row } from "./utils/filter.ts"
import { passInsert, passShow, setPassword } from "./utils/pass.ts"
import { generatePassword } from "./utils/password.ts"
import { loadStore } from "./utils/store.ts"
import { theme } from "./utils/theme.ts"
import {
  drawEmptyStore,
  drawFooter,
  drawHeader,
  drawLoading,
  type PromptDisplay,
} from "./views/chrome.ts"
import { drawHelpModal } from "./views/help.ts"
import { drawInsertPanel } from "./views/insert.ts"
import { drawEntryList } from "./views/list.ts"
import { drawPreview } from "./views/preview.ts"

const TOAST_TTL_MS = 3000

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

export interface PashDeps {
  loadStore?: (root: string) => Promise<StoreLoadResult>
  passShow?: (path: string) => Promise<string>
  passInsert?: (path: string, body: string) => Promise<void>
  resolvePassc?: () => Promise<string | null>
  transientCopy?: (bin: string, path: string) => Promise<CopyResult>
  copyText?: (text: string) => Promise<void>
  previewDebounceMs?: number
}

export interface PashController {
  view: (frame: Frame) => void
  keys: (key: Key, frame: Frame) => boolean
  bind: (redraw: () => void, exit: (code?: number) => void) => void
  start: () => Promise<void>
  dispose: () => void
  getState: () => State
}

export function createPashApp(storeRoot: string, deps: PashDeps = {}): PashController {
  const loadStoreFn = deps.loadStore ?? loadStore
  const passShowFn = deps.passShow ?? passShow
  const passInsertFn = deps.passInsert ?? passInsert
  const resolvePasscFn = deps.resolvePassc ?? resolvePassc
  const transientCopyFn = deps.transientCopy ?? transientCopy
  const copyTextFn = deps.copyText ?? copyText

  let state: State = initialState
  let insertState: InsertState = initialInsertState
  let submittingInsert = false
  let listHeight = 20

  // Memoized derived rows — only recomputed when entries, filterQuery, or collapsed change.
  let cachedEntries: Entry[] = state.entries
  let cachedQuery = state.filterQuery
  let cachedCollapsed: ReadonlySet<string> = state.collapsed
  let cachedRows: Row[] = []
  let cachedEntryCount = 0

  let redrawFn: () => void = () => {}
  let exitFn: (code?: number) => void = () => {}
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  const passcPromise = resolvePasscFn()
  const previewCache = new PreviewCache(() => redrawFn(), passShowFn, deps.previewDebounceMs)

  function getRows(): Row[] {
    if (
      state.entries !== cachedEntries ||
      state.filterQuery !== cachedQuery ||
      state.collapsed !== cachedCollapsed
    ) {
      cachedEntries = state.entries
      cachedQuery = state.filterQuery
      cachedCollapsed = state.collapsed

      let count = 0
      for (const e of state.entries) {
        if (e.kind === "entry") count++
      }
      cachedEntryCount = count

      if (state.filterQuery !== "") {
        cachedRows = searchEntries(state.entries, state.filterQuery)
      } else {
        const out: Row[] = []
        for (const entry of state.entries) {
          if (!isHidden(state.collapsed, entry.parent)) out.push({ entry })
        }
        cachedRows = out
      }
    }
    return cachedRows
  }

  function selectedEntry(): Entry | null {
    // scriptc types rows[i] as never-undefined, so `?.` on an out-of-bounds read leaks null
    const rows = getRows()
    const i = state.selectedIndex
    return i >= 0 && i < rows.length ? rows[i].entry : null
  }

  /** Single atomic state commit: clamp selection, sync preview cache, trigger redraw. */
  function commit(next: State, forceRedraw = false): void {
    const prev = state
    state = next
    const rows = getRows()
    const clamped = reducer(state, {
      type: "select",
      index: state.selectedIndex,
      rows: listHeight,
      total: rows.length,
    })
    if (clamped !== state) state = clamped

    const sel = selectedEntry()
    previewCache.select(sel?.kind === "entry" ? sel.path : null)

    if (state !== prev || forceRedraw) redrawFn()
  }

  function dispatch(action: Action): void {
    commit(reducer(state, action))
  }

  function showToast(toast: Toast): void {
    if (toastTimer !== null) clearTimeout(toastTimer)
    dispatch({ type: "toast", toast })
    toastTimer = setTimeout(() => {
      toastTimer = null
      dispatch({ type: "toast", toast: null })
    }, TOAST_TTL_MS)
  }

  async function reload(): Promise<void> {
    const res = await loadStoreFn(storeRoot)
    previewCache.invalidate()
    commit(reducer(state, { type: "loaded", entries: res.entries, error: res.error }), true)
  }

  function selectIndex(index: number): void {
    dispatch({ type: "select", index, rows: listHeight, total: getRows().length })
  }

  async function copySelected(): Promise<void> {
    const sel = selectedEntry()
    if (!sel || sel.kind !== "entry") return
    const bin = await passcPromise
    if (!bin) {
      showToast({ text: "passc not found — install it or set $PASH_PASSC", kind: "error" })
      return
    }
    const result = await transientCopyFn(bin, sel.path)
    showToast(
      result.ok
        ? {
            text: `Copied ${sel.path} (auto-clear in ${result.clearIn ?? 45}s)`,
            kind: "success",
          }
        : { text: `Copy failed: ${result.error ?? "unknown"}`, kind: "error" }
    )
  }

  async function insertEntry(path: string, password: string, method: InsertMethod): Promise<void> {
    try {
      await passInsertFn(path, `${password}\n`)
      dispatch({ type: "mode", mode: "normal" })
      await reload()
      showToast({
        text:
          method === "generate"
            ? `Created ${path} (generated, ${password.length} chars)`
            : `Created ${path}`,
        kind: "success",
      })
    } catch (err) {
      showToast({ text: `Insert failed: ${errorMessage(err)}`, kind: "error" })
    }
  }

  async function editEntry(): Promise<void> {
    const sel = selectedEntry()
    if (!sel || sel.kind !== "entry") return
    if (!state.draft) {
      showToast({ text: "Password must be non-empty", kind: "error" })
      return
    }
    try {
      const body = await passShowFn(sel.path)
      await passInsertFn(sel.path, setPassword(body, state.draft))
      previewCache.invalidate()
      commit(reducer(state, { type: "mode", mode: "normal" }), true)
      showToast({ text: `Updated ${sel.path}`, kind: "success" })
    } catch (err) {
      showToast({ text: `Edit failed: ${errorMessage(err)}`, kind: "error" })
    }
  }

  function submitInsert(): void {
    if (submittingInsert) return
    const path = insertState.path.trim()
    if (insertState.method === "manual" && !insertState.manualPassword) {
      showToast({ text: "Password must be non-empty", kind: "error" })
      return
    }
    let password: string
    try {
      password =
        insertState.method === "generate"
          ? generatePassword(insertState.rules)
          : insertState.manualPassword
    } catch (err) {
      showToast({ text: errorMessage(err), kind: "error" })
      return
    }
    submittingInsert = true
    insertEntry(path, password, insertState.method).finally(() => {
      submittingInsert = false
    })
  }

  function handlePromptKey(mode: "filter" | "edit", key: Key): boolean {
    const filtering = mode === "filter"
    const name = keyName(key)
    if (name === "esc") {
      if (filtering) dispatch({ type: "filter", query: "" })
      dispatch({ type: "mode", mode: "normal" })
      return true
    }
    if (name === "enter") {
      if (filtering) dispatch({ type: "mode", mode: "normal" })
      else void editEntry()
      return true
    }
    if (filtering && (name === "down" || name === "ctrl-n")) {
      selectIndex(state.selectedIndex + 1)
      return true
    }
    if (filtering && (name === "up" || name === "ctrl-p")) {
      selectIndex(state.selectedIndex - 1)
      return true
    }
    const value = editLine(filtering ? state.filterQuery : state.draft, key)
    if (value !== null) {
      dispatch(filtering ? { type: "filter", query: value } : { type: "draft", value })
    }
    return true
  }

  function runCommand(cmd: Command): void {
    const rows = getRows()
    const sel = selectedEntry()
    const halfPage = Math.max(1, Math.floor(listHeight / 2))
    const isOpenGroup = sel?.kind === "group" && !state.collapsed.has(sel.path)

    switch (cmd) {
      case "down":
        selectIndex(state.selectedIndex + 1)
        break
      case "up":
        selectIndex(state.selectedIndex - 1)
        break
      case "pageDown":
        selectIndex(state.selectedIndex + halfPage)
        break
      case "pageUp":
        selectIndex(state.selectedIndex - halfPage)
        break
      case "top":
        selectIndex(0)
        break
      case "bottom":
        selectIndex(rows.length - 1)
        break
      case "collapse":
        if (isOpenGroup && sel) {
          dispatch({ type: "toggle-group", path: sel.path })
        } else if (sel) {
          const parentIdx = rows.findIndex((r) => r.entry.path === sel.parent)
          if (parentIdx >= 0) selectIndex(parentIdx)
        }
        break
      case "expand":
        if (sel?.kind === "group" && !isOpenGroup) {
          dispatch({ type: "toggle-group", path: sel.path })
        }
        break
      case "activate":
        if (sel?.kind === "group") dispatch({ type: "toggle-group", path: sel.path })
        else void copySelected()
        break
      case "reveal":
        if (sel?.kind === "entry") {
          dispatch({ type: "reveal", path: state.revealedPath === sel.path ? null : sel.path })
        }
        break
      case "filter":
        dispatch({ type: "mode", mode: "filter" })
        break
      case "insert":
        insertState = initialInsertState
        submittingInsert = false
        dispatch({ type: "mode", mode: "insert" })
        break
      case "edit":
        if (sel?.kind === "entry") dispatch({ type: "mode", mode: "edit" })
        break
      case "yankPath":
        if (sel) {
          const cmdText = `pass ${sel.path}`
          copyTextFn(cmdText).then(
            () => showToast({ text: `Copied: ${cmdText}`, kind: "success" }),
            (err) => showToast({ text: `Copy failed: ${errorMessage(err)}`, kind: "error" })
          )
        }
        break
      case "back":
        if (sel?.kind === "entry" && state.revealedPath === sel.path) {
          dispatch({ type: "reveal", path: null })
        } else if (state.filterQuery) {
          dispatch({ type: "filter", query: "" })
        }
        break
      case "reload":
        reload().then(() => showToast({ text: "Reloaded store", kind: "success" }))
        break
      case "help":
        dispatch({ type: "mode", mode: "help" })
        break
      case "quit":
        exitFn(0)
        break
    }
  }

  function keys(key: Key, _frame: Frame): boolean {
    if (keyName(key) === "ctrl-c") {
      exitFn(0)
      return true
    }

    if (state.mode === "insert") {
      const result = stepInsertKey(insertState, key, (path) =>
        state.entries.some((e) => e.kind === "entry" && e.path === path)
      )
      if (result.state !== insertState) {
        insertState = result.state
        redrawFn()
      }
      if (result.effect.type === "cancel") dispatch({ type: "mode", mode: "normal" })
      else if (result.effect.type === "submit") submitInsert()
      else if (result.effect.type === "error")
        showToast({ text: result.effect.message, kind: "error" })
      return true
    }

    if (state.mode === "filter" || state.mode === "edit") {
      return handlePromptKey(state.mode, key)
    }

    const cmd = commandFor(key)
    if (state.mode === "help") {
      if (cmd === "help" || cmd === "back" || cmd === "quit") {
        dispatch({ type: "mode", mode: "normal" })
      }
      return true
    }
    if (cmd) {
      runCommand(cmd)
      return true
    }
    return false
  }

  function view(frame: Frame): void {
    const { rect } = frame
    const nextHeight = Math.max(1, rect.rows - 3)
    if (nextHeight !== listHeight) {
      listHeight = nextHeight
      const clamped = reducer(state, {
        type: "select",
        index: state.selectedIndex,
        rows: listHeight,
        total: getRows().length,
      })
      if (clamped !== state) state = clamped
    }

    if (state.loading) {
      drawLoading(frame, rect)
      return
    }
    if (state.entries.length === 0 && !state.loadError) {
      drawEmptyStore(frame, rect, storeRoot)
      return
    }

    const [headerRect, bodyRect, promptRect, helpRect] = split(rect, "rows", [1, -1, 1, 1])
    const searching = state.filterQuery !== ""
    const rows = getRows()
    const sel = selectedEntry()
    const selectedEntryPath = sel?.kind === "entry" ? sel.path : null
    const revealed = selectedEntryPath !== null && state.revealedPath === selectedEntryPath

    drawHeader(
      frame,
      headerRect,
      storeRoot,
      searching ? `${rows.length} of ${cachedEntryCount} entries` : `${cachedEntryCount} entries`,
      state.loadError
    )

    if (state.mode === "help") {
      drawHelpModal(frame, bodyRect)
    } else {
      const listWidth = Math.min(40, Math.max(24, Math.floor(rect.columns * 0.35)))
      const [listRect, rightRect] = split(bodyRect, "columns", [listWidth, -1])

      drawEntryList(
        frame,
        listRect,
        rows,
        state.collapsed,
        searching,
        state.selectedIndex,
        state.scrollOffset
      )

      if (state.mode === "insert") {
        drawInsertPanel(frame, rightRect, insertState)
      } else {
        let groupSize = 0
        if (sel?.kind === "group") {
          const prefix = sel.path + "/"
          for (const e of state.entries) {
            if (e.kind === "entry" && e.path.startsWith(prefix)) groupSize++
          }
        }
        drawPreview(frame, rightRect, sel, groupSize, previewCache.get(selectedEntryPath), revealed)
      }
    }

    let prompt: PromptDisplay | null = null
    if (state.mode === "filter") {
      prompt = { label: "/", color: theme.lavender, value: state.filterQuery, active: true }
    } else if (state.mode === "edit") {
      prompt = {
        label: `${selectedEntryPath ?? ""} new password:`,
        color: theme.peach,
        value: "•".repeat(state.draft.length),
        active: true,
      }
    } else if (searching) {
      prompt = { label: "/", color: theme.lavender, value: state.filterQuery, active: false }
    }

    drawFooter(frame, promptRect, helpRect, state.mode, prompt, state.toast)
  }

  return {
    view,
    keys,
    bind(redraw, exit) {
      redrawFn = redraw
      exitFn = exit
    },
    async start() {
      await reload()
    },
    dispose() {
      if (toastTimer !== null) clearTimeout(toastTimer)
      previewCache.dispose()
    },
    getState() {
      return state
    },
  }
}
