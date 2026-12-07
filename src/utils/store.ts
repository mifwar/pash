import { readdir, stat } from "node:fs/promises"
import { join } from "node:path"
import type { Entry, StoreLoadResult } from "../types/entry.ts"

/**
 * Walk a `pass` store root and produce a flat list of entries + groups.
 *
 * Order: **DFS, parent-before-children**. Top-level groups are emitted
 * alphabetically, each followed by its (recursively walked) subtree,
 * then top-level entries. Empty directories are pruned, matching `pass`.
 */
export async function loadStore(root: string): Promise<StoreLoadResult> {
  try {
    await stat(root)
  } catch {
    return { entries: [], root, error: `Store not found at ${root}` }
  }

  const entries: Entry[] = []

  async function walk(dir: string, depth: number, parent: string): Promise<number> {
    let items
    try {
      items = await readdir(dir, { withFileTypes: true })
    } catch {
      return 0
    }

    let childCount = 0

    const subdirs = items
      .filter((i) => i.isDirectory() && !i.name.startsWith("."))
      .map((i) => i.name)
      .sort()

    for (const sub of subdirs) {
      const subAbs = join(dir, sub)
      const subRel = parent ? `${parent}/${sub}` : sub

      const placeholderIdx = entries.length
      entries.push({
        path: subRel,
        name: sub,
        parent,
        depth,
        kind: "group",
        absPath: subAbs,
      })
      if ((await walk(subAbs, depth + 1, subRel)) > 0) {
        childCount++
      } else {
        entries.splice(placeholderIdx, 1)
      }
    }

    const gpgFiles = items
      .filter((i) => i.isFile() && i.name.endsWith(".gpg"))
      .map((i) => i.name)
      .sort()

    for (const file of gpgFiles) {
      const stem = file.replace(/\.gpg$/, "")
      const entryPath = parent ? `${parent}/${stem}` : stem
      entries.push({
        path: entryPath,
        name: stem,
        parent,
        depth,
        kind: "entry",
        absPath: join(dir, file),
      })
      childCount++
    }

    return childCount
  }

  await walk(root, 0, "")

  return { entries, root, error: null }
}
