import { test } from "node:test"
import assert from "node:assert/strict"
import { createTestApp, type Key } from "tui"
import { createPashApp } from "./app.ts"
import { initialInsertState, insertReducer } from "./insert-state.ts"
import { commandFor, editLine } from "./keymap.ts"
import { initialState, isHidden, reducer } from "./state.ts"
import type { Entry } from "./types/entry.ts"
import { searchEntries } from "./utils/filter.ts"
import { parseEntry, setPassword } from "./utils/pass.ts"
import {
  DEFAULT_PASSWORD_RULES,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  generatePassword,
} from "./utils/password.ts"

const makeKey = (overrides: Partial<Key> = {}): Key => ({
  name: "char",
  text: "",
  base: "",
  event: "press",
  ctrl: false,
  alt: false,
  shift: false,
  alone: true,
  ...overrides,
})

const select = (s: typeof initialState, index: number, rows = 5, total = 20) =>
  reducer(s, { type: "select", index, rows, total })

test("select clamps and scrolls minimally", () => {
  let s = select(initialState, 7) // past the 5-row window
  assert.deepEqual([s.selectedIndex, s.scrollOffset], [7, 3])
  s = select(s, 5) // still visible: no scroll
  assert.deepEqual([s.selectedIndex, s.scrollOffset], [5, 3])
  s = select(s, 99) // bottom
  assert.deepEqual([s.selectedIndex, s.scrollOffset], [19, 15])
  s = select(s, -4) // top
  assert.deepEqual([s.selectedIndex, s.scrollOffset], [0, 0])
  assert.equal(select(s, 0), s, "no-op returns same state")
  s = select(select(initialState, 19), 19, 5, 3) // list shrank
  assert.deepEqual([s.selectedIndex, s.scrollOffset], [2, 0])
})

test("isHidden checks every ancestor", () => {
  const collapsed = new Set(["cloud"])
  assert.equal(isHidden(collapsed, "cloud/aws"), true)
  assert.equal(isHidden(collapsed, "cloud"), true)
  assert.equal(isHidden(collapsed, "cloudy"), false)
  assert.equal(isHidden(collapsed, ""), false)
})

test("editLine handles typing, paste, backspace, control keys", () => {
  assert.equal(editLine("ab", makeKey({ text: "c", base: "c" })), "abc")
  assert.equal(editLine("ab", makeKey({ name: "paste", text: "cde\n" })), "abcde")
  assert.equal(editLine("ab", makeKey({ name: "backspace" })), "a")
  assert.equal(editLine("ab", makeKey({ text: "n", ctrl: true })), null)
  assert.equal(editLine("ab", makeKey({ name: "tab" })), null)
})

test("commandFor maps keys and special keys", () => {
  assert.equal(commandFor(makeKey({ text: "j" })), "down")
  assert.equal(commandFor(makeKey({ name: "down" })), "down")
  assert.equal(commandFor(makeKey({ text: "d", ctrl: true })), "pageDown")
  assert.equal(commandFor(makeKey({ name: "escape" })), "back")
  assert.equal(commandFor(makeKey({ text: "z" })), undefined)
})

test("parseEntry splits frontmatter from password", () => {
  const p = parseEntry("# Login: me\n# URL: x.com\n\nhunter2\nextra")
  assert.deepEqual(p.frontmatter, { login: "me", url: "x.com" })
  assert.equal(p.password, "hunter2")
})

test("setPassword replaces only the password line", () => {
  assert.equal(setPassword("# Login: me\n\nold\nextra\n", "new"), "# Login: me\n\nnew\nextra\n")
  assert.equal(setPassword("old", "new"), "new")
  assert.equal(setPassword("# Login: me", "new"), "# Login: me\nnew")
})

test("searchEntries ranks fuzzy matches and returns highlight ranges", () => {
  const entries: Entry[] = [
    { path: "cloud", name: "cloud", parent: "", depth: 0, kind: "group", absPath: "/cloud" },
    {
      path: "cloud/aws/prod",
      name: "prod",
      parent: "cloud/aws",
      depth: 2,
      kind: "entry",
      absPath: "/cloud/aws/prod.gpg",
    },
    {
      path: "email/gmail",
      name: "gmail",
      parent: "email",
      depth: 1,
      kind: "entry",
      absPath: "/email/gmail.gpg",
    },
  ]
  const exact = searchEntries(entries, "gmail")
  assert.equal(exact.length, 1)
  assert.equal(exact[0].entry.path, "email/gmail")
  assert.deepEqual(exact[0].matches, [[6, 10]])

  const subseq = searchEntries(entries, "cprd")
  assert.equal(subseq.length, 1)
  assert.equal(subseq[0].entry.path, "cloud/aws/prod")
  assert.ok(subseq[0].matches && subseq[0].matches.length > 0)
})

test("generatePassword honors length, charsets, and exclusions", () => {
  const pw = generatePassword({ ...DEFAULT_PASSWORD_RULES, length: 32 })
  assert.equal(pw.length, 32)
  assert.match(pw, /[A-Z]/)
  assert.match(pw, /[a-z]/)
  assert.match(pw, /[0-9]/)
  assert.match(pw, /[^A-Za-z0-9]/)

  const noSym = generatePassword({
    ...DEFAULT_PASSWORD_RULES,
    length: 40,
    symbols: false,
    excludeAmbiguous: true,
  })
  assert.equal(noSym.length, 40)
  assert.match(noSym, /^[A-Za-z0-9]+$/)
  assert.doesNotMatch(noSym, /[0O1lI]/)

  const safeAndCustom = generatePassword({
    ...DEFAULT_PASSWORD_RULES,
    length: 64,
    excludeShellUnsafe: true,
    excludeChars: "@!#%aA",
  })
  assert.equal(safeAndCustom.length, 64)
  assert.doesNotMatch(safeAndCustom, /[$&*(){}[\]|;<>?@!#%aA]/)

  assert.throws(() =>
    generatePassword({
      ...DEFAULT_PASSWORD_RULES,
      uppercase: false,
      lowercase: false,
      numbers: false,
      symbols: false,
    })
  )

  assert.throws(() =>
    generatePassword({
      ...DEFAULT_PASSWORD_RULES,
      uppercase: false,
      lowercase: false,
      symbols: false,
      numbers: true,
      excludeChars: "0123456789",
    })
  )
})

test("insertReducer manages steps, length clamping, and keeps at least one charset", () => {
  let s = insertReducer(initialInsertState, { type: "path", value: "email/test" })
  s = insertReducer(s, { type: "step", step: "method" })
  assert.equal(s.step, "method")
  assert.equal(s.method, "generate")

  s = insertReducer(s, { type: "length", delta: -100 })
  assert.equal(s.rules.length, MIN_PASSWORD_LENGTH)
  s = insertReducer(s, { type: "length", delta: 500 })
  assert.equal(s.rules.length, MAX_PASSWORD_LENGTH)

  for (const idx of [1, 2, 3]) {
    s = insertReducer(s, { type: "move-rule", delta: idx - s.ruleIndex })
    s = insertReducer(s, { type: "toggle-rule" })
  }
  assert.equal(s.rules.uppercase, false)
  assert.equal(s.rules.lowercase, false)
  assert.equal(s.rules.numbers, false)
  assert.equal(s.rules.symbols, true)

  s = insertReducer(s, { type: "move-rule", delta: 1 })
  const beforeLastToggle = s
  s = insertReducer(s, { type: "toggle-rule" })
  assert.equal(s, beforeLastToggle, "cannot disable the last remaining character class")

  s = insertReducer(s, { type: "exclude-chars", value: "$@" })
  assert.equal(s.rules.excludeChars, "$@")

  s = insertReducer(s, { type: "toggle-method" })
  assert.equal(s.method, "manual")
  s = insertReducer(s, { type: "manual-password", value: "secret" })
  s = insertReducer(s, { type: "toggle-visibility" })
  assert.equal(s.manualPassword, "secret")
  assert.equal(s.showManualPassword, true)
})

test("TUI renders tree, masked preview, plaintext reveal, filter, and help", async () => {
  const entries: Entry[] = [
    { path: "email", name: "email", parent: "", depth: 0, kind: "group", absPath: "/store/email" },
    {
      path: "email/gmail",
      name: "gmail",
      parent: "email",
      depth: 1,
      kind: "entry",
      absPath: "/store/email/gmail.gpg",
    },
  ]
  let exited: number | null = null
  const controller = createPashApp("/store", {
    loadStore: async () => ({ entries, root: "/store", error: null }),
    passShow: async () => "# Login: me@gmail.com\n\nsuper-secret-pass\n",
    resolvePassc: async () => "/bin/fake-passc",
    transientCopy: async () => ({ ok: true, clearIn: 45 }),
    previewDebounceMs: 0,
  })
  const app = createTestApp({
    columns: 100,
    rows: 24,
    view: controller.view,
    keys: controller.keys,
  })
  controller.bind(
    () => {
      app.frame.redraw()
      app.settle()
    },
    (code = 0) => {
      exited = code
    }
  )
  await controller.start()
  app.settle()

  // Initial screen shows group + entry
  let screen = app.screen().join("\n")
  assert.match(screen, /pash \/store/)
  assert.match(screen, /1 entries/)
  assert.match(screen, /email\//)

  // Move to email/gmail -> masked preview appears (not plaintext)
  app.press("j")
  await new Promise((r) => setTimeout(r, 10))
  app.settle()
  screen = app.screen().join("\n")
  assert.match(screen, /me@gmail\.com/)
  assert.match(screen, /17 chars/)
  assert.doesNotMatch(screen, /super-secret-pass/)

  // Press p -> reveals plaintext
  app.press("p")
  app.settle()
  screen = app.screen().join("\n")
  assert.match(screen, /plaintext visible/)
  assert.match(screen, /super-secret-pass/)

  // Press / and type gmail -> flat ranked filter
  app.press("/")
  app.type("gmail")
  app.settle()
  screen = app.screen().join("\n")
  assert.match(screen, /email\/gmail/)
  assert.match(screen, /1 of 1 entries/)

  // Esc clears filter; a query with no matches renders empty results
  app.press("escape")
  app.press("/")
  app.type(";")
  app.settle()
  screen = app.screen().join("\n")
  assert.match(screen, /0 of 1 entries/)
  assert.match(screen, /no matches/)

  // Esc clears filter, ? opens help, Esc closes help, q quits
  app.press("escape")
  app.press("?")
  app.settle()
  assert.match(app.screen().join("\n"), /Toggle plaintext preview/)
  app.press("escape")
  app.press("q")
  assert.equal(exited, 0)
  controller.dispose()
})
