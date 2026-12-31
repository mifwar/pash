// Runs inside the page, so it can't use anything outside its own body.
// Without a job it only reports the page and the fields it found. It never submits.
// ponytail: main frame and light DOM only; add allFrames or shadow roots if a site needs them.
export function fillPage(job) {
  // timeOrigin differs for every page load. Checked here, inside the page being filled,
  // because Ardia 0.2.53 can inject into the page that replaced the requested document.
  const here = { href: location.href, origin: location.origin, loadedAt: performance.timeOrigin }
  if (job && (job.origin !== here.origin || job.loadedAt !== here.loadedAt)) return { moved: true }

  const usable = (el) => {
    const box = el.getBoundingClientRect()
    return (
      !el.disabled &&
      !el.readOnly &&
      box.width > 0 &&
      box.height > 0 &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
  }
  const inputs = [...document.querySelectorAll("input")].filter(usable)
  const hint = (el) => (el.getAttribute("autocomplete") || "").toLowerCase()

  const passwords = inputs.filter((el) => el.type === "password" && !hint(el).includes("new-password"))
  const password = passwords.find((el) => hint(el).includes("current-password")) || passwords[0]

  const texts = inputs.filter((el) => ["text", "email", "tel"].includes(el.type))
  const named = (el) =>
    hint(el).includes("username") ||
    hint(el).includes("email") ||
    el.type === "email" ||
    /user|login|email|identifier/i.test(el.name + " " + el.id)
  let login
  if (password) {
    const before = texts.filter(
      (el) =>
        el.form === password.form &&
        el.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING
    )
    login = before.findLast(named) || before.at(-1)
  } else {
    login = texts.find((el) => hint(el).includes("username")) || texts.find(named)
  }

  const put = (el, value) => {
    if (!el || !value) return false
    el.focus()
    el.value = value
    el.dispatchEvent(new Event("input", { bubbles: true }))
    el.dispatchEvent(new Event("change", { bubbles: true }))
    return true
  }
  if (!job) return { ...here, login: !!login, password: !!password }
  return { login: put(login, job.login), password: put(password, job.password) }
}
