// Builds a synthetic repository with a very large working-copy change, for profiling the Changes panel.
// Usage: bun bench/make-repo.ts <dir> [--files 8000] [--deleted 1500] [--modified 3000] [--added 1500] [--staged 0.3] [--lines 30] [--churn 0]
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync, unlinkSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

const args = process.argv.slice(2)
const dir = args[0]
if (!dir) throw new Error("usage: bun bench/make-repo.ts <dir> [--files N] ...")
const opt = (name: string, fallback: number) => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : Number(args[index + 1])
}
const TOTAL = opt("files", 8000)
const DELETED = opt("deleted", 1500)
const MODIFIED = opt("modified", 3000)
const ADDED = opt("added", 1500)
const STAGED = opt("staged", 0.3)
const LINES = opt("lines", 30)
// Also rewrite every Nth line of modified files, for long diffs.
const CHURN = opt("churn", 0)

let seed = 42
const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]

const AREAS = ["packages", "apps", "services", "libs", "tools"]
const MODULES = ["auth", "billing", "checkout", "search", "profile", "orders", "catalog", "notify", "admin", "ui"]
const SUBS = ["components", "hooks", "utils", "api", "models", "store", "views", "tests", "__generated__"]
const EXTS = [".ts", ".tsx", ".js", ".css", ".json", ".md"]

const pathFor = (i: number) => {
  const depth = 2 + (i % 4)
  const parts = [pick(AREAS), `${pick(MODULES)}-${i % 37}`]
  for (let d = 2; d < depth; d++) parts.push(pick(SUBS))
  parts.push(`file-${i}${pick(EXTS)}`)
  return parts.join("/")
}

const body = (i: number, lines: number) =>
  Array.from({ length: lines }, (_, l) =>
    l % 10 === 0
      ? `export function handler${i}_${l}(input: string, count: number) {`
      : l % 10 === 9
        ? "}"
        : `  const value${l} = input.slice(${l}, ${l + (i % 13)}) + String(count * ${l}) // line ${l} of ${i}`,
  ).join("\n") + "\n"

const git = (...argv: string[]) => execFileSync("git", ["-C", dir, ...argv], { stdio: "pipe", maxBuffer: 1 << 30 })

rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
git("init", "-q", "-b", "main")
git("config", "user.email", "bench@example.com")
git("config", "user.name", "bench")

const paths: string[] = []
for (let i = 0; i < TOTAL; i++) {
  const path = pathFor(i)
  paths.push(path)
  mkdirSync(join(dir, dirname(path)), { recursive: true })
  writeFileSync(join(dir, path), body(i, LINES))
}
git("add", "-A")
git("commit", "-q", "-m", "base")

const staged: string[] = []
for (let i = 0; i < DELETED; i++) {
  unlinkSync(join(dir, paths[i]))
  if (rand() < STAGED) staged.push(paths[i])
}
for (let i = DELETED; i < DELETED + MODIFIED; i++) {
  const file = join(dir, paths[i])
  const lines = readFileSync(file, "utf8").split("\n")
  // Drop a stretch and rewrite a couple of lines, so each file has a deletion-heavy diff with intra-line edits.
  lines.splice(3, 5)
  lines[12] = lines[12]?.replace("String", "Number") ?? ""
  lines.splice(20, 0, `  // added in ${i}`, `  const extra = ${i}`)
  if (CHURN) for (let l = 25; l < lines.length; l += CHURN) lines[l] = lines[l].replace("count", "total")
  writeFileSync(file, lines.join("\n"))
  if (rand() < STAGED) staged.push(paths[i])
}
for (let i = 0; i < ADDED; i++) {
  const path = pathFor(TOTAL + i)
  mkdirSync(join(dir, dirname(path)), { recursive: true })
  writeFileSync(join(dir, path), body(TOTAL + i, 7))
}
for (let index = 0; index < staged.length; index += 500) git("add", "-A", "--", ...staged.slice(index, index + 500))

const shortstat = (extra: string[]) =>
  git("diff", "--shortstat", ...extra)
    .toString()
    .trim()
console.log(`repo: ${dir}`)
console.log(`unstaged: ${shortstat([])}`)
console.log(`staged:   ${shortstat(["--cached"])}`)
console.log(`HEAD:     ${shortstat(["HEAD"])}`)
console.log(`untracked: ${ADDED}`)
