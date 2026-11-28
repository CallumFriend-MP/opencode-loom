import { execFile } from "node:child_process"
import { open } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import type { BranchCommits, ChangedFile, Changes, DiffMode, FileDiff, GitResult } from "./rpc"

const TIMEOUT_MS = 30_000
const MAX_FILES = 5_000
// Untracked files bigger than this get no line count; diffs bigger than this are not shown.
const MAX_COUNT_BYTES = 1024 * 1024
const MAX_PATCH_BYTES = 4 * 1024 * 1024
// Enough context to include every line of nearly any file, so the panel can expand unchanged stretches locally.
const FULL_CONTEXT = "-U100000"
const BATCH = 200

const ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" }

type Output = { code: number; stdout: string; stderr: string }

const git = (directory: string, args: string[], signal?: AbortSignal) =>
  new Promise<Output>((resolve) => {
    execFile(
      "git",
      ["-C", directory, ...args],
      { timeout: TIMEOUT_MS, maxBuffer: MAX_PATCH_BYTES * 2, signal, env: ENV },
      (error, stdout, stderr) => {
        const code = error ? (typeof (error as { code?: unknown }).code === "number" ? (error as { code: number }).code : -1) : 0
        resolve({ code, stdout: String(stdout), stderr: String(stderr || (error && code === -1 ? error.message : "")) })
      },
    )
  })

const fail = (output: Output, fallback: string): GitResult => ({
  ok: false,
  output: output.stderr.trim() || output.stdout.trim() || fallback,
})

const checkPaths = (paths: string[]) => paths.every((path) => path.length > 0 && !isAbsolute(path) && !path.split("/").includes(".."))

// `git diff --numstat -z`: "added\tdeleted\tpath\0", or "added\tdeleted\t\0old\0new\0" for a rename; "-" for binary.
const parseNumstat = (output: string) => {
  const counts = new Map<string, { added: number; deleted: number; binary: boolean }>()
  const parts = output.split("\0")
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]
    if (!part) continue
    const [added, deleted, path] = part.split("\t")
    const target = path === "" ? parts[(index += 2)] : path
    if (!target) continue
    counts.set(target, {
      added: added === "-" ? 0 : Number(added),
      deleted: deleted === "-" ? 0 : Number(deleted),
      binary: added === "-",
    })
  }
  return counts
}

const countLines = async (path: string) => {
  const handle = await open(path, "r").catch(() => undefined)
  if (!handle) return { added: 0, binary: false }
  try {
    const { size } = await handle.stat()
    if (size > MAX_COUNT_BYTES) return { added: 0, binary: false }
    const buffer = Buffer.alloc(size)
    await handle.read(buffer, 0, size, 0)
    if (buffer.includes(0)) return { added: 0, binary: true }
    const text = buffer.toString("utf8")
    return { added: text.length === 0 ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0), binary: false }
  } finally {
    await handle.close()
  }
}

export async function listChanges(directory: string, signal?: AbortSignal): Promise<Changes> {
  const [status, unstagedStat, stagedStat] = await Promise.all([
    git(directory, ["status", "--porcelain=v2", "-z", "--branch", "--untracked-files=all"], signal),
    git(directory, ["diff", "--numstat", "-z", "--no-ext-diff"], signal),
    git(directory, ["diff", "--cached", "--numstat", "-z", "--no-ext-diff"], signal),
  ])
  if (status.code !== 0) throw new Error(status.stderr.trim() || "git status failed")
  const unstagedCounts = parseNumstat(unstagedStat.stdout)
  const stagedCounts = parseNumstat(stagedStat.stdout)

  let branch: string | undefined
  const files: ChangedFile[] = []
  const parts = status.stdout.split("\0")
  for (let index = 0; index < parts.length && files.length < MAX_FILES; index++) {
    const entry = parts[index]
    if (!entry) continue
    if (entry.startsWith("# branch.head ")) {
      const head = entry.slice("# branch.head ".length)
      if (head !== "(detached)") branch = head
      continue
    }
    if (entry.startsWith("#")) continue
    const kind = entry[0]
    let path: string
    let oldPath: string | undefined
    let xy = ".."
    if (kind === "?") path = entry.slice(2)
    else if (kind === "1") {
      xy = entry.slice(2, 4)
      path = entry.split(" ").slice(8).join(" ")
    } else if (kind === "2") {
      xy = entry.slice(2, 4)
      path = entry.split(" ").slice(9).join(" ")
      oldPath = parts[++index]
    } else if (kind === "u") {
      xy = "UU"
      path = entry.split(" ").slice(10).join(" ")
    } else continue

    const staged = kind === "u" ? "U" : xy[0] !== "." ? xy[0] : undefined
    const unstaged = kind === "?" ? "?" : kind === "u" ? "U" : xy[1] !== "." ? xy[1] : undefined
    const stagedCount = stagedCounts.get(path)
    const unstagedCount = unstagedCounts.get(path)
    const untracked = kind === "?" ? await countLines(join(directory, path)) : undefined
    files.push({
      path,
      ...(oldPath ? { oldPath } : {}),
      ...(staged ? { staged } : {}),
      ...(unstaged ? { unstaged } : {}),
      stagedAdded: stagedCount?.added ?? 0,
      stagedDeleted: stagedCount?.deleted ?? 0,
      unstagedAdded: untracked?.added ?? unstagedCount?.added ?? 0,
      unstagedDeleted: unstagedCount?.deleted ?? 0,
      binary: !!(stagedCount?.binary || unstagedCount?.binary || untracked?.binary),
    })
  }
  return { ...(branch ? { branch } : {}), files, truncated: files.length >= MAX_FILES }
}

const MAX_COMMITS = 100
// A full or abbreviated commit id, optionally "^" for its parent; anything else is refused before reaching git.
const REVISION = /^[0-9a-f]{7,40}\^?$/

// The branch this one is compared with: the remote's default branch, else a conventional main branch that exists.
async function baseRef(directory: string, signal?: AbortSignal) {
  const remoteHead = await git(directory, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], signal)
  const candidates = [remoteHead.code === 0 ? remoteHead.stdout.trim() : "", "origin/main", "origin/master", "main", "master"]
  for (const candidate of candidates.filter(Boolean)) {
    const exists = await git(directory, ["rev-parse", "--verify", "--quiet", `${candidate}^{commit}`], signal)
    if (exists.code === 0) return candidate
  }
}

const sumCounts = (counts: Map<string, { added: number; deleted: number }>) =>
  [...counts.values()].reduce((sum, value) => ({ added: sum.added + value.added, deleted: sum.deleted + value.deleted }), {
    added: 0,
    deleted: 0,
  })

// Commits on this branch that its base doesn't have, newest first. Merge commits are left out: their changes
// already arrive through the commits they merge.
export async function branchCommits(directory: string, signal?: AbortSignal): Promise<BranchCommits> {
  const base = await baseRef(directory, signal)
  if (!base) return { commits: [], added: 0, deleted: 0 }
  const mergeBase = await git(directory, ["merge-base", base, "HEAD"], signal)
  if (mergeBase.code !== 0) return { base, commits: [], added: 0, deleted: 0 }
  const from = mergeBase.stdout.trim()
  const [head, log, total] = await Promise.all([
    git(directory, ["rev-parse", "HEAD"], signal),
    git(
      directory,
      ["log", "--no-merges", "--no-color", "-z", `--max-count=${MAX_COMMITS}`, "--format=%x01%H%x1f%s", "--numstat", `${base}..HEAD`],
      signal,
    ),
    git(directory, ["diff", "--numstat", "-z", "--no-ext-diff", "-M", from, "HEAD"], signal),
  ])
  if (log.code !== 0) throw new Error(log.stderr.trim() || "git log failed")
  const commits = log.stdout
    .split("\x01")
    .filter(Boolean)
    .map((entry) => {
      const [header, ...rest] = entry.split("\n")
      const [sha, subject = ""] = header.split("\x1f")
      const { added, deleted } = sumCounts(parseNumstat(rest.join("\n").replace(/^\0+/, "")))
      return { sha, subject: subject.replace(/\0/g, ""), added, deleted }
    })
  return { base, from, head: head.stdout.trim(), commits, ...sumCounts(parseNumstat(total.stdout)) }
}

// Files changed between two commits, in the working-copy shape with the change carried in the staged fields.
export async function rangeFiles(directory: string, from: string, to: string, signal?: AbortSignal): Promise<ChangedFile[]> {
  if (!REVISION.test(from) || !REVISION.test(to)) throw new Error("Invalid revision")
  const [status, numstat] = await Promise.all([
    git(directory, ["diff", "--name-status", "-z", "--no-ext-diff", "-M", from, to], signal),
    git(directory, ["diff", "--numstat", "-z", "--no-ext-diff", "-M", from, to], signal),
  ])
  if (status.code !== 0) throw new Error(status.stderr.trim() || "git diff failed")
  const counts = parseNumstat(numstat.stdout)
  const files: ChangedFile[] = []
  const parts = status.stdout.split("\0")
  for (let index = 0; index < parts.length && files.length < MAX_FILES; index++) {
    const letter = parts[index]?.[0]
    if (!letter) continue
    const renamed = letter === "R" || letter === "C"
    const oldPath = renamed ? parts[++index] : undefined
    const path = parts[++index]
    if (!path) continue
    const count = counts.get(path)
    files.push({
      path,
      ...(oldPath ? { oldPath } : {}),
      staged: letter,
      stagedAdded: count?.added ?? 0,
      stagedDeleted: count?.deleted ?? 0,
      unstagedAdded: 0,
      unstagedDeleted: 0,
      binary: !!count?.binary,
    })
  }
  return files
}

export async function fileDiff(
  input: { directory: string; path: string; oldPath?: string; mode: DiffMode; untracked: boolean; from?: string; to?: string },
  signal?: AbortSignal,
): Promise<FileDiff> {
  if (!checkPaths([input.path, ...(input.oldPath ? [input.oldPath] : [])])) throw new Error("Invalid path")
  if (input.mode === "range" && !(input.from && input.to && REVISION.test(input.from) && REVISION.test(input.to)))
    throw new Error("Invalid revision")
  const paths = input.oldPath && input.mode !== "unstaged" ? [input.oldPath, input.path] : [input.path]
  const base = ["diff", "--no-color", "--no-ext-diff", FULL_CONTEXT]
  // An untracked file has no index or HEAD version, so it is compared with nothing; exit code 1 means "differs".
  const args = input.untracked
    ? [...base, "--no-index", "--", "/dev/null", input.path]
    : input.mode === "range"
      ? [...base, "-M", input.from ?? "", input.to ?? "", "--", ...paths]
      : input.mode === "staged"
        ? [...base, "--cached", "-M", "--", ...paths]
        : input.mode === "all"
          ? [...base, "HEAD", "-M", "--", ...paths]
          : [...base, "--", ...paths]
  const output = await git(input.directory, args, signal)
  if (output.code !== 0 && !(input.untracked && output.code === 1)) {
    if (output.stderr.includes("maxBuffer")) return { patch: "", binary: false, tooLarge: true }
    throw new Error(output.stderr.trim() || "git diff failed")
  }
  if (output.stdout.length > MAX_PATCH_BYTES) return { patch: "", binary: false, tooLarge: true }
  const binary = /^Binary files .* differ$/m.test(output.stdout)
  return { patch: binary ? "" : output.stdout, binary, tooLarge: false }
}

const batched = async (directory: string, paths: string[], build: (batch: string[]) => string[]) => {
  for (let index = 0; index < paths.length; index += BATCH) {
    const output = await git(directory, build(paths.slice(index, index + BATCH)))
    if (output.code !== 0) return fail(output, "git failed")
  }
  return { ok: true, output: "" }
}

export async function stage(directory: string, paths: string[]): Promise<GitResult> {
  if (paths.length === 0) return { ok: true, output: "" }
  if (!checkPaths(paths)) return { ok: false, output: "Invalid path" }
  return batched(directory, paths, (batch) => ["add", "-A", "--", ...batch])
}

export async function unstage(directory: string, paths: string[]): Promise<GitResult> {
  if (paths.length === 0) return { ok: true, output: "" }
  if (!checkPaths(paths)) return { ok: false, output: "Invalid path" }
  const head = await git(directory, ["rev-parse", "--verify", "--quiet", "HEAD"])
  return batched(directory, paths, (batch) =>
    head.code === 0 ? ["restore", "--staged", "--", ...batch] : ["rm", "--cached", "-r", "-q", "--", ...batch],
  )
}

// Discards working-copy changes: tracked files go back to the index version, untracked files are deleted.
export async function revert(directory: string, tracked: string[], untracked: string[]): Promise<GitResult> {
  if (!checkPaths([...tracked, ...untracked])) return { ok: false, output: "Invalid path" }
  if (tracked.length > 0) {
    const result = await batched(directory, tracked, (batch) => ["restore", "--worktree", "--", ...batch])
    if (!result.ok) return result
  }
  if (untracked.length > 0) return batched(directory, untracked, (batch) => ["clean", "-f", "-q", "--", ...batch])
  return { ok: true, output: "" }
}
