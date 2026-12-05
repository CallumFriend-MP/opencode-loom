import { execFile, spawn } from "node:child_process"
import { open, stat } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import type { BranchCommits, ChangedFile, Changes, CommitResult, DiffMode, FileDiff, GitResult } from "./rpc"

const TIMEOUT_MS = 30_000
const MAX_FILES = 25_000
// Untracked files bigger than this get no line count; full-context diffs bigger than this fall back to compact context.
const MAX_COUNT_BYTES = 1024 * 1024
const MAX_FULL_CONTEXT_BYTES = 2 * 1024 * 1024
const MAX_PATCH_BYTES = 4 * 1024 * 1024
// Enough context to include every line of nearly any file, so the panel can expand unchanged stretches locally.
const FULL_CONTEXT = "-U100000"
const COMPACT_CONTEXT = "-U20"
const BATCH = 200
const COUNT_CONCURRENCY = 16
const COUNT_CACHE_MAX = MAX_FILES

const ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" }

type Output = { code: number; stdout: string; stderr: string }

const git = (directory: string, args: string[], signal?: AbortSignal) =>
  new Promise<Output>((resolve) => {
    execFile(
      "git",
      ["-C", directory, ...args],
      { timeout: TIMEOUT_MS, maxBuffer: MAX_PATCH_BYTES * 2, signal, env: ENV },
      (error, stdout, stderr) => {
        const code = error
          ? typeof (error as { code?: unknown }).code === "number"
            ? (error as { code: number }).code
            : -1
          : 0
        resolve({ code, stdout: String(stdout), stderr: String(stderr || (error && code === -1 ? error.message : "")) })
      },
    )
  })

const fail = (output: Output, fallback: string): GitResult => ({
  ok: false,
  output: output.stderr.trim() || output.stdout.trim() || fallback,
})

const checkPaths = (paths: string[]) =>
  paths.every((path) => path.length > 0 && !isAbsolute(path) && !path.split("/").includes(".."))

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

const countCache = new Map<string, { mtimeMs: number; size: number; added: number; binary: boolean }>()
const rememberCount = (path: string, entry: { mtimeMs: number; size: number; added: number; binary: boolean }) => {
  countCache.delete(path)
  if (countCache.size >= COUNT_CACHE_MAX) countCache.delete(countCache.keys().next().value!)
  countCache.set(path, entry)
}

const countLines = async (path: string) => {
  const info = await stat(path).catch(() => undefined)
  if (!info || !info.isFile()) return { added: 0, binary: false }
  if (info.size > MAX_COUNT_BYTES) return { added: 0, binary: false }
  const cached = countCache.get(path)
  if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) {
    return { added: cached.added, binary: cached.binary }
  }
  const handle = await open(path, "r").catch(() => undefined)
  if (!handle) return { added: 0, binary: false }
  try {
    if (info.size === 0) return { added: 0, binary: false }
    const buffer = Buffer.allocUnsafe(info.size)
    const { bytesRead } = await handle.read(buffer, 0, info.size, 0)
    let newlines = 0
    for (let i = 0; i < bytesRead; i++) {
      const byte = buffer[i]
      if (byte === 0) {
        const result = { added: 0, binary: true }
        rememberCount(path, { mtimeMs: info.mtimeMs, size: info.size, ...result })
        return result
      }
      if (byte === 10) newlines++
    }
    const added = bytesRead === 0 ? 0 : newlines + (buffer[bytesRead - 1] === 10 ? 0 : 1)
    const result = { added, binary: false }
    rememberCount(path, { mtimeMs: info.mtimeMs, size: info.size, ...result })
    return result
  } finally {
    await handle.close()
  }
}

const mapLimited = async <T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> => {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  })
  await Promise.all(workers)
  return results
}

// Two 32-bit FNV-1a variants and the length; a refresh is only skipped when all three match.
const fingerprint = (text: string) => {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 0x01000193)
    b = Math.imul(b ^ code, 0x5bd1e995)
  }
  return `${text.length.toString(36)}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`
}

/**
 * The working copy's changes. With `since`, the version the caller already has, an identical result comes back as
 * `unchanged` with no files, which spares sending and applying thousands of entries on every poll.
 */
export async function listChanges(directory: string, signal?: AbortSignal, since?: string): Promise<Changes> {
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
  const untrackedIndices: number[] = []
  // Entries past MAX_FILES are only counted, so the panel can say how many it isn't listing.
  let total = 0
  const parts = status.stdout.split("\0")
  for (let index = 0; index < parts.length; index++) {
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

    if (++total > MAX_FILES) continue
    const staged = kind === "u" ? "U" : xy[0] !== "." ? xy[0] : undefined
    const unstaged = kind === "?" ? "?" : kind === "u" ? "U" : xy[1] !== "." ? xy[1] : undefined
    const stagedCount = stagedCounts.get(path)
    const unstagedCount = unstagedCounts.get(path)
    if (kind === "?") untrackedIndices.push(files.length)
    files.push({
      path,
      ...(oldPath ? { oldPath } : {}),
      ...(staged ? { staged } : {}),
      ...(unstaged ? { unstaged } : {}),
      stagedAdded: stagedCount?.added ?? 0,
      stagedDeleted: stagedCount?.deleted ?? 0,
      unstagedAdded: unstagedCount?.added ?? 0,
      unstagedDeleted: unstagedCount?.deleted ?? 0,
      binary: !!(stagedCount?.binary || unstagedCount?.binary),
    })
  }
  if (untrackedIndices.length > 0) {
    const counted = await mapLimited(untrackedIndices, COUNT_CONCURRENCY, (fileIndex) =>
      countLines(join(directory, files[fileIndex].path)),
    )
    for (let i = 0; i < untrackedIndices.length; i++) {
      const file = files[untrackedIndices[i]]
      const info = counted[i]
      file.unstagedAdded = info.added
      if (info.binary) file.binary = true
    }
  }
  const result = { ...(branch ? { branch } : {}), files, total, truncated: total > files.length }
  const version = fingerprint(JSON.stringify(result))
  if (since === version)
    return { ...(branch ? { branch } : {}), files: [], total, truncated: result.truncated, version, unchanged: true }
  return { ...result, version }
}

const MAX_COMMITS = 100
// A full or abbreviated commit id, optionally "^" for its parent; anything else is refused before reaching git.
const REVISION = /^[0-9a-f]{7,40}\^?$/

// A branch name from GitHub, refused when it could be read as an option or a revision expression.
const BRANCH_NAME = /^(?!-)(?!.*\.\.)[\w./-]+$/

// The branch this one is compared with: a preferred base (a PR's target branch) when it exists, else the remote's
// default branch, else a conventional main branch that exists.
async function baseRef(directory: string, signal?: AbortSignal, preferred?: string) {
  const remoteHead = await git(directory, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], signal)
  const wanted = preferred && BRANCH_NAME.test(preferred) ? [`origin/${preferred}`, preferred] : []
  const candidates = [
    ...wanted,
    remoteHead.code === 0 ? remoteHead.stdout.trim() : "",
    "origin/main",
    "origin/master",
    "main",
    "master",
  ]
  for (const candidate of candidates.filter(Boolean)) {
    const exists = await git(directory, ["rev-parse", "--verify", "--quiet", `${candidate}^{commit}`], signal)
    if (exists.code === 0) return candidate
  }
}

const sumCounts = (counts: Map<string, { added: number; deleted: number }>) =>
  [...counts.values()].reduce(
    (sum, value) => ({ added: sum.added + value.added, deleted: sum.deleted + value.deleted }),
    {
      added: 0,
      deleted: 0,
    },
  )

// Commits on this branch that its base doesn't have, newest first. Merge commits are left out: their changes
// already arrive through the commits they merge.
export async function branchCommits(
  directory: string,
  signal?: AbortSignal,
  preferredBase?: string,
  baseSha?: string,
): Promise<BranchCommits> {
  const base = await baseRef(directory, signal, preferredBase)
  if (!base) return { commits: [], added: 0, deleted: 0 }
  // GitHub's PR diff starts at the merge base with its own tip of the base branch; measuring from that commit, when
  // it's present locally, makes "all commits" match the PR even if the local base ref is behind.
  const githubBase =
    baseSha && /^[0-9a-f]{40}$/.test(baseSha)
      ? (await git(directory, ["cat-file", "-e", `${baseSha}^{commit}`], signal)).code === 0
        ? baseSha
        : undefined
      : undefined
  const mergeBase = await git(directory, ["merge-base", githubBase ?? base, "HEAD"], signal)
  if (mergeBase.code !== 0) return { base, commits: [], added: 0, deleted: 0 }
  const from = mergeBase.stdout.trim()
  const [head, log, total] = await Promise.all([
    git(directory, ["rev-parse", "HEAD"], signal),
    git(
      directory,
      [
        "log",
        "--no-merges",
        "--no-color",
        "-z",
        `--max-count=${MAX_COMMITS}`,
        "--format=%x01%H%x1f%ct%x1f%s",
        "--numstat",
        `${githubBase ?? base}..HEAD`,
      ],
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
      const [sha, seconds = "", ...subjectParts] = header.split("\x1f")
      const { added, deleted } = sumCounts(parseNumstat(rest.join("\n").replace(/^\0+/, "")))
      const time = Number(seconds) * 1000
      return {
        sha,
        subject: subjectParts.join("\x1f").replace(/\0/g, ""),
        added,
        deleted,
        ...(Number.isFinite(time) && time > 0 ? { time } : {}),
      }
    })
  return {
    base,
    from,
    head: head.stdout.trim(),
    ...(githubBase ? { baseSha: githubBase } : {}),
    commits,
    ...sumCounts(parseNumstat(total.stdout)),
  }
}

// Files changed between two commits, in the working-copy shape with the change carried in the staged fields.
export async function rangeFiles(
  directory: string,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<{ files: ChangedFile[]; total: number }> {
  if (!REVISION.test(from) || !REVISION.test(to)) throw new Error("Invalid revision")
  const [status, numstat] = await Promise.all([
    git(directory, ["diff", "--name-status", "-z", "--no-ext-diff", "-M", from, to], signal),
    git(directory, ["diff", "--numstat", "-z", "--no-ext-diff", "-M", from, to], signal),
  ])
  if (status.code !== 0) throw new Error(status.stderr.trim() || "git diff failed")
  const counts = parseNumstat(numstat.stdout)
  const files: ChangedFile[] = []
  let total = 0
  const parts = status.stdout.split("\0")
  for (let index = 0; index < parts.length; index++) {
    const letter = parts[index]?.[0]
    if (!letter) continue
    const renamed = letter === "R" || letter === "C"
    const oldPath = renamed ? parts[++index] : undefined
    const path = parts[++index]
    if (!path) continue
    if (++total > MAX_FILES) continue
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
  return { files, total }
}

export async function fileDiff(
  input: {
    directory: string
    path: string
    oldPath?: string
    mode: DiffMode
    untracked: boolean
    ignoreWhitespace?: boolean
    from?: string
    to?: string
  },
  signal?: AbortSignal,
): Promise<FileDiff> {
  if (!checkPaths([input.path, ...(input.oldPath ? [input.oldPath] : [])])) throw new Error("Invalid path")
  if (input.mode === "range" && !(input.from && input.to && REVISION.test(input.from) && REVISION.test(input.to)))
    throw new Error("Invalid revision")
  const paths = input.oldPath && input.mode !== "unstaged" ? [input.oldPath, input.path] : [input.path]
  const buildArgs = (contextFlag: string) => {
    const base = ["diff", "--no-color", "--no-ext-diff", contextFlag]
    if (input.ignoreWhitespace && !input.untracked) base.push("-w")
    // An untracked file has no index or HEAD version, so it is compared with nothing; exit code 1 means "differs".
    return input.untracked
      ? [...base, "--no-index", "--", "/dev/null", input.path]
      : input.mode === "range"
        ? [...base, "-M", input.from ?? "", input.to ?? "", "--", ...paths]
        : input.mode === "staged"
          ? [...base, "--cached", "-M", "--", ...paths]
          : input.mode === "all"
            ? [...base, "HEAD", "-M", "--", ...paths]
            : [...base, "--", ...paths]
  }
  let output = await git(input.directory, buildArgs(FULL_CONTEXT), signal)
  const fullTooBig =
    output.stderr.includes("maxBuffer") || (output.code === 0 && output.stdout.length > MAX_FULL_CONTEXT_BYTES)
  // Huge files with small edits fall back to compact context so the diff stays fast over RPC instead of failing.
  if (fullTooBig && !input.untracked) {
    output = await git(input.directory, buildArgs(COMPACT_CONTEXT), signal)
  }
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

const gitStdin = (directory: string, args: string[], input: string) =>
  new Promise<Output>((resolve) => {
    const child = spawn("git", ["-C", directory, ...args], { env: ENV })
    let stdout = ""
    let stderr = ""
    let done = false
    const finish = (code: number) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    }
    const timer = setTimeout(() => {
      child.kill("SIGTERM")
      finish(-1)
    }, TIMEOUT_MS)
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")))
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")))
    child.on("error", (error) => {
      stderr += error.message
      finish(-1)
    })
    child.on("close", (code) => finish(code ?? -1))
    child.stdin.end(input)
  })

/** Applies a single-hunk or partial-line unified patch to stage, unstage, or discard. */
export async function applyPatch(
  directory: string,
  patch: string,
  target: "stage" | "unstage" | "discard",
): Promise<GitResult> {
  if (!patch.trim()) return { ok: false, output: "Empty patch" }
  const args =
    target === "stage"
      ? ["apply", "--cached", "--recount", "--whitespace=nowarn", "-"]
      : target === "unstage"
        ? ["apply", "--cached", "-R", "--recount", "--whitespace=nowarn", "-"]
        : ["apply", "-R", "--recount", "--whitespace=nowarn", "-"]
  const output = await gitStdin(directory, args, patch)
  return output.code === 0 ? { ok: true, output: "" } : fail(output, "git apply failed")
}

export async function commitChanges(directory: string, message: string, push = false): Promise<CommitResult> {
  const trimmed = message.trim()
  if (!trimmed) return { ok: false, committed: false, pushed: false, output: "Commit message is required" }
  const committed = await git(directory, ["commit", "-m", trimmed])
  if (committed.code !== 0) {
    const info = fail(committed, "git commit failed")
    return { ok: false, committed: false, pushed: false, output: info.output }
  }
  if (!push) return { ok: true, committed: true, pushed: false, output: "" }
  const pushed = await git(directory, ["push"])
  if (pushed.code !== 0) {
    const info = fail(pushed, "git push failed")
    return { ok: false, committed: true, pushed: false, output: info.output }
  }
  return { ok: true, committed: true, pushed: true, output: "" }
}

const DRAFT_DIFF_CHARS = 16_000

/** Collects staged (or working-copy) diff context and recent commit subjects for AI commit message drafting. */
export async function commitPromptContext(directory: string, signal?: AbortSignal) {
  const [recent, stagedStat, stagedDiff] = await Promise.all([
    git(directory, ["log", "-n", "5", "--format=%s"], signal),
    git(directory, ["diff", "--cached", "--stat", "--no-color"], signal),
    git(directory, ["diff", "--cached", "--no-color", "--no-ext-diff", "-U3"], signal),
  ])
  if (stagedStat.stdout.trim() || stagedDiff.stdout.trim()) {
    return {
      scope: "staged" as const,
      recent: recent.code === 0 ? recent.stdout.trim() : "",
      stat: stagedStat.stdout.trim(),
      diff: stagedDiff.stdout.slice(0, DRAFT_DIFF_CHARS),
    }
  }
  const [workStat, workDiff, untracked] = await Promise.all([
    git(directory, ["diff", "--stat", "--no-color"], signal),
    git(directory, ["diff", "--no-color", "--no-ext-diff", "-U3"], signal),
    git(directory, ["ls-files", "--others", "--exclude-standard"], signal),
  ])
  const extraFiles = untracked.stdout
    .split("\n")
    .filter(Boolean)
    .slice(0, 40)
    .map((path) => `new file: ${path}`)
    .join("\n")
  const stat = [workStat.stdout.trim(), extraFiles].filter(Boolean).join("\n")
  if (!stat && !workDiff.stdout.trim()) return undefined
  return {
    scope: "working" as const,
    recent: recent.code === 0 ? recent.stdout.trim() : "",
    stat,
    diff: workDiff.stdout.slice(0, DRAFT_DIFF_CHARS),
  }
}
