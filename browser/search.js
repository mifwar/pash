// Port of score_path and search_entries in src/filter.blood. Keep the two in step.
export function score(path, query) {
  const hay = path.toLowerCase()
  const needle = query.toLowerCase()
  const nameStart = path.lastIndexOf("/") + 1
  const extra = hay.length - needle.length

  const inName = hay.indexOf(needle, nameStart)
  if (inName >= 0) {
    return {
      score: 200 + (inName === nameStart ? 40 : 20) - extra,
      ranges: [[inName, inName + needle.length]],
    }
  }
  const inPath = hay.indexOf(needle)
  if (inPath >= 0) {
    const boundary = inPath === 0 || hay[inPath - 1] === "/"
    return {
      score: 150 + (boundary ? 25 : 0) - extra,
      ranges: [[inPath, inPath + needle.length]],
    }
  }

  const at = []
  for (let i = 0; i < hay.length && at.length < needle.length; i++) {
    if (hay[i] === needle[at.length]) at.push(i)
  }
  if (at.length < needle.length) return null

  let total = 0
  let run = 0
  const ranges = []
  at.forEach((pos, i) => {
    if (i > 0 && pos === at[i - 1] + 1) {
      run++
      total += 10 + run * 4
      ranges.at(-1)[1] = pos + 1
    } else {
      run = 0
      ranges.push([pos, pos + 1])
      const before = hay[pos - 1]
      total += pos === 0 || before === "/" ? 16 : "-_.".includes(before) ? 10 : 2
    }
    if (pos >= nameStart) total += 6
  })
  total -= at.at(-1) - at[0] + 1 - needle.length
  total -= Math.floor(extra / 4)
  return { score: total, ranges }
}

const byPath = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

export function search(entries, query) {
  return entries
    .map((path) => ({ path, ...score(path, query) }))
    .filter((row) => row.ranges)
    .sort((a, b) => b.score - a.score || byPath(a.path, b.path))
}

const REGISTRY_NAMES = "ac biz co com desa edu gob gov go mil my ne net or org sch web".split(" ")

// "example" for login.example.co.uk. Only the owner of a domain picks this part, so
// github.evil.com gives "evil". Same rule as site_of in pash-host.
export function siteName(hostname) {
  const labels = hostname.replace(/\.$/, "").split(".")
  if (labels.length < 2 || /^\d+$/.test(labels.at(-1))) return ""
  const long = labels.length > 2 && labels.at(-1).length === 2 && REGISTRY_NAMES.includes(labels.at(-2))
  return labels.at(long ? -3 : -2)
}

// With no query: entries used on this site, then ones named after it, then the rest.
// A matching name only affects order; it is not trust.
export function suggest(entries, hostname, used) {
  const site = siteName(hostname)
  const rank = (path) => {
    if (used.includes(path)) return used.indexOf(path) - used.length
    return site.length > 2 && path.toLowerCase().includes(site) ? 0 : 1
  }
  return entries
    .map((path) => ({ path, ranges: [] }))
    .sort((a, b) => rank(a.path) - rank(b.path) || byPath(a.path, b.path))
}
