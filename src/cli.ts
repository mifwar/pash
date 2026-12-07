#!/usr/bin/env node
import { runApp } from "tui"
import pkg from "../package.json" with { type: "json" }
import { createPashApp } from "./app.ts"
import { KEYMAP } from "./keymap.ts"
import { resolveStoreRoot } from "./utils/xdg.ts"

function helpText(): string {
  const bindings = KEYMAP.map((b) => `    ${b.label.padEnd(13)}${b.description}`).join("\n")
  return `
  ${pkg.description}

  Usage
    $ pash [path]

  Options
    --store      Override password store root (default: $PASSWORD_STORE_DIR or ~/.password-store)
    --version    Show version
    --help       Show this help

  Key bindings
${bindings}
`
}

function parseArgs(argv: readonly string[]): {
  help: boolean
  version: boolean
  store?: string
} {
  let store: string | undefined
  let positional: string | undefined

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--help" || arg === "-h") return { help: true, version: false }
    if (arg === "--version" || arg === "-v") return { help: false, version: true }
    if (arg === "--store" && i + 1 < argv.length) {
      store = argv[++i]
    } else if (arg.startsWith("--store=")) {
      store = arg.slice("--store=".length)
    } else if (!arg.startsWith("-") && positional === undefined) {
      positional = arg
    }
  }

  return { help: false, version: false, store: store ?? positional }
}

const parsed = parseArgs(process.argv.slice(2))
if (parsed.help) {
  console.log(helpText())
  process.exit(0)
}
if (parsed.version) {
  console.log(pkg.version)
  process.exit(0)
}

const storeRoot = parsed.store ?? resolveStoreRoot()
const controller = createPashApp(storeRoot)
const app = runApp({
  view: controller.view,
  keys: controller.keys,
  onSignal: () => {
    controller.dispose()
  },
})

controller.bind(
  () => app.redraw(),
  (code = 0) => {
    controller.dispose()
    app.exit(code)
  }
)

void controller.start()
