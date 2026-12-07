import { execCommand } from "./exec.ts"

/**
 * Resolve the user's `passc` binary.
 *
 * Order:
 * 1. $PASH_PASSC (test hook / explicit override)
 * 2. `passc` on $PATH
 */
export async function resolvePassc(): Promise<string | null> {
  if (process.env.PASH_PASSC) return process.env.PASH_PASSC

  try {
    const found = (await execCommand("which", ["passc"])).trim()
    return found || null
  } catch {
    return null
  }
}

/**
 * Copy non-secret text to the regular clipboard. macOS only, like the
 * passc/tc pipeline.
 */
export async function copyText(text: string): Promise<void> {
  await execCommand("pbcopy", [], text)
}

export type CopyResult = {
  ok: boolean
  /** Seconds until the pasteboard auto-clears, if reported. */
  clearIn: number | null
  /** Error message on failure. */
  error?: string
}

/**
 * Run `passc <entry>` and parse the "Will clear in N seconds" line
 * from stdout for the toast.
 *
 * The passc wrapper decrypts via `pass show` and pushes to the
 * transient pasteboard via `tc`. We never see the plaintext in pash
 * — that's the whole point.
 */
export async function transientCopy(passcBin: string, entryPath: string): Promise<CopyResult> {
  try {
    const stdout = await execCommand(passcBin, [entryPath])
    const match = stdout.match(/Will clear in (\d+) seconds/)
    const clearIn = match?.[1] ? parseInt(match[1], 10) : null
    return { ok: true, clearIn }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, clearIn: null, error: message }
  }
}
