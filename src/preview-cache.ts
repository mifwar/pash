import { passShow, parseEntry, type ParsedEntry } from "./utils/pass.ts"

export type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; parsed: ParsedEntry }
  | { status: "error"; error: string }

const CACHE_MAX = 32
/** Holding j/k shouldn't spawn a gpg decrypt for every row passed. */
const DEBOUNCE_MS = 150

const IDLE: PreviewState = { status: "idle" }
const LOADING: PreviewState = { status: "loading" }

/**
 * Debounced LRU cache for decrypted `pass show` previews.
 * Errors aren't cached: revisiting a failed entry retries.
 */
export class PreviewCache {
  private cache = new Map<string, ParsedEntry>()
  private failure: { path: string; error: string } | null = null
  private activePath: string | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private requestId = 0
  private onChange: () => void
  private showFn: (path: string) => Promise<string>
  private debounceMs: number

  constructor(
    onChange: () => void,
    showFn: (path: string) => Promise<string> = passShow,
    debounceMs: number = DEBOUNCE_MS
  ) {
    this.onChange = onChange
    this.showFn = showFn
    this.debounceMs = debounceMs
  }

  /** Drop cached previews and cancel any pending decrypt (after reload/edit). */
  invalidate(): void {
    this.cache.clear()
    this.failure = null
    this.cancelPending()
    const path = this.activePath
    this.activePath = null
    if (path) this.select(path)
  }

  /** Set the currently selected entry path, scheduling a debounced decrypt if needed. */
  select(path: string | null): void {
    if (path === this.activePath) return
    this.activePath = path
    this.cancelPending()
    if (!path || this.cache.has(path)) return

    if (this.failure?.path === path) {
      this.failure = null
    }

    const req = ++this.requestId
    const startDecrypt = () => {
      this.timer = null
      this.showFn(path).then(
        (body) => {
          if (this.cache.size >= CACHE_MAX) {
            const first = this.cache.keys().next()
            if (!first.done) this.cache.delete(first.value)
          }
          this.cache.set(path, parseEntry(body))
          if (req === this.requestId) this.onChange()
        },
        (err) => {
          if (req === this.requestId) {
            this.failure = { path, error: err instanceof Error ? err.message : String(err) }
            this.onChange()
          }
        }
      )
    }

    if (this.debounceMs <= 0) {
      startDecrypt()
    } else {
      this.timer = setTimeout(startDecrypt, this.debounceMs)
    }
  }

  get(path: string | null): PreviewState {
    if (!path) return IDLE
    const parsed = this.cache.get(path)
    if (parsed) return { status: "ready", parsed }
    if (this.failure?.path === path) return { status: "error", error: this.failure.error }
    return LOADING
  }

  dispose(): void {
    this.cancelPending()
  }

  private cancelPending(): void {
    this.requestId++
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }
}
