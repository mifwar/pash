import { fillPage } from "./page.js"
import { search, suggest } from "./search.js"

const $ = (id) => document.getElementById(id)
const query = $("query")
const list = $("list")

const SEARCH_KEYS = "↑↓ move  Enter fill  ⌘Enter copy  Esc list"
const LIST_KEYS = "j k move  Enter fill  ⌘Enter copy  / search"

let entries = []
let used = [] // entries already filled on this origin, latest first
let rows = []
let selected = 0
let page = null // what readPage found, or null where extensions can't run
let busy = false

function say(text, isError = false) {
  $("status").textContent = text
  $("status").classList.toggle("error", isError)
}
const showKeys = () => say(document.activeElement === query ? SEARCH_KEYS : LIST_KEYS)

function pathNode({ path, ranges }) {
  const node = document.createElement("span")
  node.className = "path"
  const leafAt = path.lastIndexOf("/") + 1
  const folder = document.createElement("span")
  const leaf = document.createElement("span")
  leaf.className = "leaf"
  for (let i = 0; i < path.length; ) {
    const range = ranges.find(([start, end]) => i >= start && i < end)
    const next = range ? range[1] : (ranges.find(([start]) => start > i)?.[0] ?? path.length)
    const end = i < leafAt ? Math.min(next, leafAt) : next
    const text = path.slice(i, end)
    const part = range ? document.createElement("mark") : document.createTextNode(text)
    if (range) part.textContent = text
    ;(i < leafAt ? folder : leaf).append(part)
    i = end
  }
  node.append(folder, leaf)
  return node
}

function select(index) {
  if (!rows.length) return query.removeAttribute("aria-activedescendant")
  list.children[selected]?.setAttribute("aria-selected", "false")
  selected = Math.max(0, Math.min(index, rows.length - 1))
  const row = list.children[selected]
  row.setAttribute("aria-selected", "true")
  row.scrollIntoView({ block: "nearest" })
  query.setAttribute("aria-activedescendant", row.id)
}

function render() {
  const text = query.value.trim()
  rows = text ? search(entries, text) : suggest(entries, page?.hostname ?? "", used)
  list.replaceChildren(
    ...rows.map((row, i) => {
      const node = document.createElement("div")
      node.id = `row-${i}`
      node.className = "row"
      node.role = "option"
      node.ariaSelected = "false"
      node.append(pathNode(row))
      if (used.includes(row.path)) {
        const tag = document.createElement("span")
        tag.className = "used"
        tag.textContent = "used here"
        node.append(tag)
      }
      node.onclick = () => {
        select(i)
        choose()
      }
      return node
    })
  )
  selected = 0
  select(0)
  if (text && !rows.length) say(`No entries match "${text}"`)
  else showKeys()
}

const confirming = () => $("confirm").classList.contains("open")

function closeConfirm() {
  $("confirm").classList.remove("open")
  query.focus()
  showKeys()
}

function choose() {
  const entry = rows[selected]?.path
  if (!entry || busy) return
  if (!page) return say("pash can't fill this page. ⌘Enter copies.", true)
  if (!page.fields.login && !page.fields.password) {
    return say("No login fields on this page. ⌘Enter copies.", true)
  }
  if (page.secure && used.includes(entry)) return fill(entry)

  $("question").textContent = page.secure
    ? `${entry} has not been used on ${page.host} before.`
    : `${page.host} is not encrypted. Others on the network could read ${entry}.`
  $("fill").onclick = () => fill(entry)
  $("confirm").classList.add("open")
  // Cancel has focus, so pressing Enter twice out of habit does not fill.
  say("y fill  Esc cancel")
  $("cancel").focus()
}

const fill = (entry) => {
  const { tabId, origin, loadedAt, secure } = page
  return run(entry, { type: "fill", tabId, origin, loadedAt, remember: secure })
}

async function run(entry, message) {
  if (busy) return
  busy = true
  $("confirm").classList.remove("open")
  say(`Decrypting ${entry}`)
  // No answer means this profile still runs the worker from before an update.
  const result = (await chrome.runtime.sendMessage({ ...message, entry })) ?? {
    error: "pash was updated. Reload it on this profile's extensions page.",
  }
  busy = false
  if (result.error) {
    await clearError()
    query.focus()
    say(result.error, true)
  } else if (result.note) {
    say(result.note)
  } else {
    window.close()
  }
}

async function clearError() {
  await chrome.storage.session.remove("error")
  await chrome.action.setBadgeText({ text: "" })
}

document.addEventListener("keydown", (event) => {
  // Enter that picks a word in an input method is not a choice of entry.
  if (event.isComposing) return
  const plain = !event.ctrlKey && !event.metaKey && !event.altKey
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    const entry = rows[selected]?.path
    if (entry) run(entry, { type: "copy" })
    return
  }
  if (confirming()) {
    if (event.key === "Escape") {
      event.preventDefault()
      closeConfirm()
    } else if (event.key === "y" && plain) {
      event.preventDefault()
      $("fill").click()
    }
    return // the buttons handle Enter
  }
  const searching = document.activeElement === query
  const down =
    event.key === "ArrowDown" ||
    (event.ctrlKey && event.key === "n") ||
    (!searching && plain && event.key === "j")
  const up =
    event.key === "ArrowUp" ||
    (event.ctrlKey && event.key === "p") ||
    (!searching && plain && event.key === "k")

  if (down) select(selected + 1)
  else if (up) select(selected - 1)
  else if (event.key === "Enter") choose()
  else if (event.key === "Escape" && searching) list.focus()
  else if (event.key === "/" && !searching) query.focus()
  else return
  event.preventDefault()
})

query.addEventListener("input", render)
query.addEventListener("focus", showKeys)
list.addEventListener("focus", showKeys)
$("cancel").onclick = closeConfirm

async function readPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  try {
    const [probe] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillPage,
    })
    // The page itself says where it is, so the site shown is the one that gets filled.
    const { href, origin, loadedAt, login, password } = probe.result
    const url = new URL(href)
    return {
      tabId: tab.id,
      origin,
      loadedAt,
      host: url.host,
      hostname: url.hostname,
      secure: url.protocol === "https:" || ["localhost", "127.0.0.1"].includes(url.hostname),
      fields: { login, password },
    }
  } catch {
    return null // browser pages, the web store, PDFs
  }
}

const [found, listed, stored] = await Promise.all([
  readPage(),
  chrome.runtime.sendMessage({ type: "list" }),
  chrome.storage.session.get("error"),
])
page = found
$("site").textContent = page?.host ?? ""
if (listed.error) {
  say(listed.error, true)
} else {
  entries = listed.entries
  if (page) used = (await chrome.storage.local.get(page.origin))[page.origin] ?? []
  used = used.filter((entry) => entries.includes(entry))
  render()
  if (stored.error) {
    say(stored.error, true)
    await clearError()
  }
}
