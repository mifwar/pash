import { spawn } from "node:child_process"

/**
 * Run a subprocess without a shell, optionally writing `stdin` and returning stdout.
 * Uses `spawn` with piped stdio so `scriptc` compiles it 100% statically.
 */
export function execCommand(cmd: string, args: string[], stdin?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] })
    let out = ""
    let err = ""
    child.stdout?.on("data", (chunk: Buffer | string) => {
      out += typeof chunk === "string" ? chunk : chunk.toString("utf8")
    })
    child.stderr?.on("data", (chunk: Buffer | string) => {
      err += typeof chunk === "string" ? chunk : chunk.toString("utf8")
    })
    child.on("error", (error) => {
      reject(error)
    })
    child.on("close", (code) => {
      if (code === 0) resolve(out)
      else reject(new Error(err.trim() || `${cmd} exited with code ${code ?? 1}`))
    })
    if (stdin !== undefined) {
      child.stdin?.end(stdin)
    } else {
      child.stdin?.end()
    }
  })
}
