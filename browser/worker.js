import { fillPage } from "./page.js"

// The worker does the fill, not the popup: the GPG passphrase prompt takes focus,
// which closes the popup before the entry is decrypted.
const HOST = "dev.mifwar.pash"

// An open port keeps the worker alive while the passphrase prompt waits.
function ask(request) {
  return new Promise((resolve) => {
    const port = chrome.runtime.connectNative(HOST)
    port.onMessage.addListener((reply) => {
      resolve(reply)
      port.disconnect()
    })
    port.onDisconnect.addListener(() => {
      resolve({ error: chrome.runtime.lastError?.message || "pash-host stopped." })
    })
    port.postMessage(request)
  })
}

async function fill({ entry, tabId, origin, loadedAt, remember }) {
  // The host refuses if the entry has a URL for another site.
  const secret = await ask({ type: "get", entry, host: new URL(origin).hostname })
  if (secret.error) return { error: secret.error }

  const moved = { error: "The page changed, so nothing was filled." }
  let filled
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: fillPage,
      args: [{ login: secret.login, password: secret.password, origin, loadedAt }],
    })
    filled = result.result
  } catch {
    return moved // the tab closed, or went to a site this click gave no access to
  }
  if (filled.moved) return moved
  if (!filled.login && !filled.password) return { error: "No login fields to fill." }

  if (remember) {
    const used = (await chrome.storage.local.get(origin))[origin] || []
    await chrome.storage.local.set({ [origin]: [entry, ...used.filter((e) => e !== entry)] })
  }
  if (!secret.login) return { note: "Filled the password. This entry has no login." }
  if (!filled.login) return { note: "Filled the password only." }
  if (!filled.password) return { note: "Filled the login. Open pash again for the password." }
  return {}
}

async function copy({ entry }) {
  const result = await ask({ type: "copy", entry })
  if (result.error) return { error: result.error }
  // The Touch ID prompt closes the popup, so say it on the icon too.
  await chrome.action.setBadgeText({ text: "ok" })
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 3000)
  return { note: "Copied." }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // Only the popup may ask, never a script running in a web page.
  if (sender.url !== chrome.runtime.getURL("popup.html")) return
  if (message.type === "list") {
    ask({ type: "list" }).then(respond)
  } else if (message.type === "fill" || message.type === "copy") {
    const act = message.type === "fill" ? fill : copy
    act(message).then(async (result) => {
      // The popup may be gone by now. Keep errors for the next time it opens.
      if (result.error) {
        await chrome.storage.session.set({ error: result.error })
        await chrome.action.setBadgeText({ text: "!" })
      }
      respond(result)
    })
  } else {
    return
  }
  return true
})
