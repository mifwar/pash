import type { Entry } from "../types/entry.ts"

/** A list row: the entry plus, in search results, matched `[start, end]` inclusive ranges of its path. */
export type Row = { entry: Entry; matches?: readonly (readonly [number, number])[] }

interface ScoredMatch {
  score: number
  ranges: [number, number][]
}

/**
 * Case-insensitive fzf-style subsequence matcher with boundary, consecutive,
 * and basename bonuses. Zero external deps so `scriptc` compiles it natively.
 */
function scorePath(path: string, nameStart: number, query: string): ScoredMatch | null {
  const hay = path.toLowerCase()
  const needle = query.toLowerCase()
  const qLen = needle.length
  const hLen = hay.length
  if (qLen === 0) return { score: 0, ranges: [] }
  if (qLen > hLen) return null

  // Check if entire query matches as a contiguous substring first (strongest signal)
  const exactInName = hay.indexOf(needle, nameStart)
  if (exactInName >= 0) {
    const ranges: [number, number][] = [[exactInName, exactInName + qLen - 1]]
    const boundaryBonus = exactInName === nameStart ? 40 : 20
    return { score: 200 + boundaryBonus - (hLen - qLen), ranges }
  }

  const exactInPath = hay.indexOf(needle)
  if (exactInPath >= 0) {
    const ranges: [number, number][] = [[exactInPath, exactInPath + qLen - 1]]
    const boundary = exactInPath === 0 || hay[exactInPath - 1] === "/"
    return { score: 150 + (boundary ? 25 : 0) - (hLen - qLen), ranges }
  }

  const positions: number[] = []
  let qi = 0
  for (let hi = 0; hi < hLen && qi < qLen; hi++) {
    if (hay[hi] === needle[qi]) {
      positions.push(hi)
      qi++
    }
  }
  if (qi < qLen) return null

  let score = 0
  let consecutive = 0
  let rangeStart = -1
  const ranges: [number, number][] = []

  for (let i = 0; i < positions.length; i++) {
    const pos = positions[i]
    const prev = i > 0 ? positions[i - 1] : -2
    if (pos === prev + 1 && ranges.length > 0) {
      consecutive++
      score += 10 + consecutive * 4
      ranges[ranges.length - 1] = [rangeStart, pos]
    } else {
      consecutive = 0
      rangeStart = pos
      ranges.push([pos, pos])
      if (pos === 0 || hay[pos - 1] === "/") score += 16
      else if (hay[pos - 1] === "-" || hay[pos - 1] === "_" || hay[pos - 1] === ".") score += 10
      else score += 2
    }
    if (pos >= nameStart) score += 6
  }

  // Slight preference for tighter spans and shorter paths
  const span = positions[positions.length - 1] - positions[0] + 1
  score -= span - qLen
  score -= Math.floor((hLen - qLen) / 4)

  return { score, ranges }
}

/** Ranked search results as a flat list, with path match ranges for highlighting. */
export function searchEntries(entries: readonly Entry[], query: string): Row[] {
  const trimmed = query.trim()
  if (!trimmed) return []

  const scored: { row: Row; score: number }[] = []
  for (const entry of entries) {
    if (entry.kind !== "entry") continue
    const nameStart = entry.path.length - entry.name.length
    const hit = scorePath(entry.path, nameStart, trimmed)
    if (hit) {
      scored.push({
        row: { entry, matches: hit.ranges },
        score: hit.score,
      })
    }
  }

  scored.sort((a, b) => b.score - a.score || a.row.entry.path.localeCompare(b.row.entry.path))
  return scored.map((s) => s.row)
}
