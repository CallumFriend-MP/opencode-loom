import { execFile, spawn } from "node:child_process"
import { realpath } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { Plugin } from "@opencode/plugin"
import {
  approvePullRequest,
  branchPullRequests,
  commentPullRequest,
  commentPullRequestLines,
  markPullRequestReady,
  mergePullRequest,
  pullRequestDetails,
  pullRequests,
  pullRequestViewedFiles,
  setFileViewed,
  replyReviewThread,
  repoOf,
  requestChanges,
  resolveReviewThread,
  reviewBranchName,
  reviewPullRequest,
  searchReviewPullRequests,
} from "./github"
import {
  applyPatch,
  branchCommits,
  commitChanges,
  commitPromptContext,
  fileDiff,
  listChanges,
  rangeFiles,
  revert,
  stage,
  unstage,
} from "./changes"
import { DEFAULT_COMMIT_INSTRUCTIONS } from "./prompts"
import { type DiffMode, type GitBranch, type GitResult, type GitState, Loom, type ReviewCheckout } from "./rpc"

const STATUS_TIMEOUT_MS = 10_000
const NETWORK_TIMEOUT_MS = 5 * 60_000
const MAX_DIRECTORIES = 100
const MAX_REMOTE_BRANCHES = 2_000

// Never let git wait for a password prompt nobody can answer.
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0" }

const capture = (directory: string, args: string[], signal?: AbortSignal) =>
  new Promise<string | undefined>((resolve) => {
    execFile(
      "git",
      ["-C", directory, ...args],
      { timeout: STATUS_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024, signal, env: GIT_ENV },
      (error, stdout) => resolve(error ? undefined : stdout),
    )
  })

const WATCHED_TTL_MS = 5 * 60_000
const watchedCache = new Map<string, { value: boolean; checked: number }>()

// Re-checked periodically so turning the watcher on or off takes effect without a reload.
const isWatched = async (directory: string, signal: AbortSignal) => {
  const cached = watchedCache.get(directory)
  if (cached && Date.now() - cached.checked < WATCHED_TTL_MS) return cached.value
  const output = await capture(directory, ["config", "--bool", "core.fsmonitor"], signal)
  const value = output?.trim() === "true"
  watchedCache.set(directory, { value, checked: Date.now() })
  return value
}

// Ahead/behind compare against the last fetched upstream; background fetches (gitFetch) keep that current.
const parseStatus = (directory: string, output: string, watched: boolean): GitState => {
  let branch: string | undefined
  let head: string | undefined
  let ahead: number | undefined
  let behind: number | undefined
  let changes = 0
  for (const line of output.split("\n")) {
    if (!line) continue
    if (line.startsWith("# branch.oid ")) {
      const oid = line.slice("# branch.oid ".length)
      if (/^[0-9a-f]{40}$/.test(oid)) head = oid
    } else if (line.startsWith("# branch.head ")) {
      const head = line.slice("# branch.head ".length)
      if (head !== "(detached)") branch = head
    } else if (line.startsWith("# branch.ab ")) {
      const match = /\+(\d+) -(\d+)/.exec(line)
      if (match) {
        ahead = Number(match[1])
        behind = Number(match[2])
      }
    } else if (!line.startsWith("#")) {
      changes++
    }
  }
  return {
    directory,
    changes,
    watched,
    ...(branch === undefined ? {} : { branch }),
    ...(head === undefined ? {} : { head }),
    ...(ahead === undefined ? {} : { ahead }),
    ...(behind === undefined ? {} : { behind }),
  }
}

// Background fetching follows VS Code's git.autofetch: each repository at most once per period (the caller's setting,
// at least MIN_FETCH_PERIOD_MS), one fetch at a time, failures ignored. Worktrees share remote-tracking branches, so they fetch once through their common git dir.
const FETCH_PERIOD_MS = 180_000
const MIN_FETCH_PERIOD_MS = 60_000
const FETCH_TIMEOUT_MS = 60_000
// Fetch failures that mean credentials, not the network; fetching that repo stops until a manual pull or push succeeds.
const AUTH_FAILURE =
  /permission denied|authentication failed|could not read (username|password)|host key verification failed|terminal prompts disabled/i

const commonDirs = new Map<string, string>()
const commonDir = async (directory: string) => {
  const cached = commonDirs.get(directory)
  if (cached) return cached
  const output = await capture(directory, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  const value = output?.trim()
  if (value) commonDirs.set(directory, value)
  return value
}

const lastFetch = new Map<string, number>()
const fetching = new Set<string>()
const fetchDisabled = new Set<string>()

const fetchRepo = (directory: string) =>
  new Promise<{ ok: boolean; output: string }>((resolve) => {
    execFile(
      "git",
      ["-C", directory, "fetch", "--quiet"],
      { timeout: FETCH_TIMEOUT_MS, maxBuffer: 1024 * 1024, env: GIT_ENV },
      (error, stdout, stderr) => resolve({ ok: !error, output: `${stderr}${stdout}` }),
    )
  })

export default Plugin.define({
  // Kept from the plugin's first name: the app keys saved settings and panel tabs by this id.
  id: "opencode-worktree-sidebar",
  async setup(ctx) {
    const busy = new Set<string>()
    // Staging changes for one folder run in click order, so quick toggles never race for git's index lock.
    const queues = new Map<string, Promise<unknown>>()
    const queued = <T>(directory: string, task: () => Promise<T>): Promise<T> => {
      const next = (queues.get(directory) ?? Promise.resolve()).then(task, task)
      queues.set(
        directory,
        next.catch(() => undefined),
      )
      return next
    }
    const mutate = (directory: string, task: () => Promise<GitResult>) =>
      isAbsolute(directory)
        ? queued(directory, task).then((result) => {
            void registration.events.emit("changed", { directory })
            return result
          })
        : Promise.resolve({ ok: false, output: "Not an absolute path." })

    const registration = await ctx.rpc.register(Loom, {
      gitState: async (input, context) => {
        const { directories } = input as { directories: string[] }
        const unique = [...new Set(directories)].filter((directory) => isAbsolute(directory)).slice(0, MAX_DIRECTORIES)
        const results = await Promise.all(
          unique.map(async (directory) => {
            const [output, watched] = await Promise.all([
              capture(
                directory,
                ["--no-optional-locks", "status", "--porcelain=v2", "--branch", "--untracked-files=normal"],
                context.signal,
              ),
              isWatched(directory, context.signal),
            ])
            return output === undefined ? undefined : parseStatus(directory, output, watched)
          }),
        )
        return { states: results.filter((state): state is GitState => state !== undefined) }
      },

      gitBranches: async (input, context) => {
        const { directory } = input as { directory: string }
        const [current, locals, remotes] = await Promise.all([
          capture(directory, ["branch", "--show-current"], context.signal),
          capture(
            directory,
            ["for-each-ref", "--sort=-committerdate", "--format=%(refname:short)%00%(worktreepath)", "refs/heads"],
            context.signal,
          ),
          capture(
            directory,
            ["for-each-ref", "--sort=-committerdate", "--format=%(refname:short)", "refs/remotes"],
            context.signal,
          ),
        ])
        const branches: GitBranch[] = []
        for (const line of (locals ?? "").split("\n")) {
          if (!line) continue
          const [name, worktree] = line.split("\0")
          branches.push({ name, remote: false, ...(worktree ? { worktree } : {}) })
        }
        const remoteNames = (remotes ?? "")
          .split("\n")
          .filter((name) => name.includes("/") && !name.endsWith("/HEAD"))
          .slice(0, MAX_REMOTE_BRANCHES)
        for (const name of remoteNames) branches.push({ name, remote: true })
        const head = current?.trim()
        return { branches, ...(head ? { current: head } : {}) }
      },

      gitChanges: (input, context) => {
        const { directory } = input as { directory: string }
        if (!isAbsolute(directory)) throw new Error("Not an absolute path.")
        return listChanges(directory, context.signal)
      },

      gitCommits: (input, context) => {
        const { directory, base, baseSha } = input as { directory: string; base?: string; baseSha?: string }
        if (!isAbsolute(directory)) throw new Error("Not an absolute path.")
        return branchCommits(directory, context.signal, base, baseSha)
      },

      gitRangeFiles: async (input, context) => {
        const { directory, from, to } = input as { directory: string; from: string; to: string }
        if (!isAbsolute(directory)) throw new Error("Not an absolute path.")
        return { files: await rangeFiles(directory, from, to, context.signal) }
      },

      gitFileDiff: (input, context) => {
        const value = input as {
          directory: string
          path: string
          oldPath?: string
          mode: DiffMode
          untracked: boolean
          ignoreWhitespace?: boolean
          from?: string
          to?: string
        }
        if (!isAbsolute(value.directory)) throw new Error("Not an absolute path.")
        return fileDiff(value, context.signal)
      },

      gitStage: (input) => {
        const { directory, paths } = input as { directory: string; paths: string[] }
        return mutate(directory, () => stage(directory, paths))
      },

      gitUnstage: (input) => {
        const { directory, paths } = input as { directory: string; paths: string[] }
        return mutate(directory, () => unstage(directory, paths))
      },

      gitRevert: (input) => {
        const { directory, tracked, untracked } = input as { directory: string; tracked: string[]; untracked: string[] }
        return mutate(directory, () => revert(directory, tracked, untracked))
      },

      gitApplyPatch: (input) => {
        const { directory, patch, target } = input as {
          directory: string
          patch: string
          target: "stage" | "unstage" | "discard"
        }
        return mutate(directory, () => applyPatch(directory, patch, target))
      },

      gitCommit: async (input) => {
        const { directory, message, push } = input as { directory: string; message: string; push?: boolean }
        if (!isAbsolute(directory))
          return { ok: false, committed: false, pushed: false, output: "Not an absolute path." }
        const res = await queued(directory, () => commitChanges(directory, message, !!push))
        if (res.committed) void registration.events.emit("changed", { directory })
        if (res.pushed) await resumeFetching(directory, false)
        return res
      },

      gitDraftCommit: async (input, context) => {
        const { directory, instructions } = input as { directory: string; instructions?: string }
        if (!isAbsolute(directory)) return { ok: false, message: "", output: "Not an absolute path." }
        const info = await commitPromptContext(directory, context.signal)
        if (!info) return { ok: false, message: "", output: "No changes to summarize." }
        const prompt = [
          instructions?.trim() || DEFAULT_COMMIT_INSTRUCTIONS,
          info.recent ? `\nRecent commit subjects:\n${info.recent}` : "",
          info.stat ? `\nChanged files (${info.scope}):\n${info.stat}` : "",
          info.diff ? `\nDiff:\n${info.diff}` : "",
        ]
          .filter(Boolean)
          .join("\n")
        try {
          const generated = await ctx.experimental.generate.text({ prompt })
          const cleaned = generated.text
            .trim()
            .replace(/^```[^\n]*\n?/, "")
            .replace(/\n?```$/, "")
            .trim()
            .replace(/^["'`]+|["'`]+$/g, "")
            .trim()
          if (!cleaned) return { ok: false, message: "", output: "Model returned an empty commit message." }
          return { ok: true, message: cleaned, output: "" }
        } catch (cause: unknown) {
          return {
            ok: false,
            message: "",
            output: cause instanceof Error ? cause.message : String(cause),
          }
        }
      },

      gitPull: async (input) => {
        const { directory, runID } = input as { directory: string; runID: string }
        const result = await run(directory, runID, ["pull", "--progress"])
        if (result.ok) await resumeFetching(directory, true)
        return result
      },

      gitPush: async (input) => {
        const { directory, runID } = input as { directory: string; runID: string }
        const result = await run(directory, runID, ["push", "--progress"])
        if (result.ok) await resumeFetching(directory, false)
        return result
      },

      githubPullRequest: (input) => {
        const { repo, number } = input as { repo: string; number: number }
        return pullRequestDetails(repo, number)
      },

      githubResolveThread: (input) => {
        const { threadId, resolved } = input as { threadId: string; resolved: boolean }
        return resolveReviewThread(threadId, resolved)
      },

      githubReplyThread: (input) => {
        const { repo, number, replyTo, body } = input as {
          repo: string
          number: number
          replyTo: number
          body: string
        }
        return replyReviewThread(repo, number, replyTo, body)
      },

      githubMarkReady: (input) => {
        const { prId } = input as { prId: string }
        return markPullRequestReady(prId)
      },

      githubCommentLines: (input) => commentPullRequestLines(input as Parameters<typeof commentPullRequestLines>[0]),

      githubMergePullRequest: (input) => mergePullRequest(input as Parameters<typeof mergePullRequest>[0]),

      githubViewedFiles: (input) => {
        const { repo, number } = input as { repo: string; number: number }
        return pullRequestViewedFiles(repo, number)
      },

      githubSetViewed: (input) => {
        const { prId, path, viewed } = input as { prId: string; path: string; viewed: boolean }
        return setFileViewed(prId, path, viewed)
      },

      githubRequestChanges: (input) => {
        const { repo, number, body } = input as { repo: string; number: number; body: string }
        return requestChanges(repo, number, body)
      },

      githubApprovePullRequest: (input) => {
        const { repo, number } = input as { repo: string; number: number }
        return approvePullRequest(repo, number)
      },

      githubCommentPullRequest: (input) => {
        const { repo, number, body } = input as { repo: string; number: number; body: string }
        return commentPullRequest(repo, number, body)
      },

      githubPullRequests: (input) => {
        const { directories } = input as { directories: string[] }
        return pullRequests(directories.filter((directory) => isAbsolute(directory)).slice(0, MAX_DIRECTORIES))
      },

      githubBranchPullRequests: (input) => {
        const { folders } = input as { folders: { directory: string; branch: string }[] }
        return branchPullRequests(folders.filter((item) => isAbsolute(item.directory)).slice(0, MAX_DIRECTORIES))
      },

      // Fetches the repositories behind these folders that are due; returns the folders whose repo fetched.
      gitFetch: async (input) => {
        const { directories, periodMs } = input as { directories: string[]; periodMs?: number }
        const period = Math.max(MIN_FETCH_PERIOD_MS, periodMs ?? FETCH_PERIOD_MS)
        const repos = new Map<string, string[]>()
        for (const directory of directories.slice(0, MAX_DIRECTORIES)) {
          if (!isAbsolute(directory)) continue
          const repo = await commonDir(directory)
          if (!repo) continue
          repos.set(repo, [...(repos.get(repo) ?? []), directory])
        }
        const now = Date.now()
        const due = [...repos].filter(
          ([repo, folders]) =>
            !fetching.has(repo) &&
            !fetchDisabled.has(repo) &&
            now - (lastFetch.get(repo) ?? 0) >= period &&
            !folders.some((folder) => busy.has(folder)),
        )
        const fetched = await Promise.all(
          due.map(async ([repo, folders]) => {
            fetching.add(repo)
            lastFetch.set(repo, now)
            try {
              const result = await fetchRepo(folders[0])
              if (!result.ok && AUTH_FAILURE.test(result.output)) fetchDisabled.add(repo)
              return result.ok ? folders : []
            } finally {
              fetching.delete(repo)
            }
          }),
        )
        return { fetched: fetched.flat() }
      },

      gitSwitch: async (input) => {
        const { directory, runID, branch, remote } = input as {
          directory: string
          runID: string
          branch: string
          remote: boolean
        }
        if (!remote) return run(directory, runID, ["switch", branch])
        // A remote branch switches to its local counterpart, creating a tracking branch the first time.
        const local = branch.slice(branch.indexOf("/") + 1)
        const exists = await capture(directory, ["show-ref", "--verify", "--quiet", `refs/heads/${local}`])
        return exists === undefined
          ? run(directory, runID, ["switch", "--track", branch])
          : run(directory, runID, ["switch", local])
      },

      githubSearchReviewPrs: async (input) => {
        const { directory, query } = input as { directory: string; query: string }
        if (!isAbsolute(directory)) return { status: "error", message: "Not an absolute path.", items: [] }
        return searchReviewPullRequests(directory, query)
      },

      githubReviewCheckout: async (input) => {
        const { directory, runID, repo, number } = input as {
          directory: string
          runID: string
          repo: string
          number: number
        }
        if (!isAbsolute(directory)) return { ok: false, reason: "error", output: "Not an absolute path." }
        if (busy.has(directory)) {
          return { ok: false, reason: "error", output: "Another git action is still running here." }
        }
        busy.add(directory)
        try {
          return await reviewCheckout(directory, runID, repo, number)
        } finally {
          busy.delete(directory)
        }
      },
    })

    // A manual pull or push that worked proves the credentials, so background fetching may try again; a pull also
    // just fetched, so the next background fetch waits a full period.
    const resumeFetching = async (directory: string, fetched: boolean) => {
      const repo = await commonDir(directory)
      if (!repo) return
      fetchDisabled.delete(repo)
      if (fetched) lastFetch.set(repo, Date.now())
    }

    const emit = (runID: string, text: string) => void registration.events.emit("output", { runID, text })

    // Runs a command in `directory`, streaming its output to the run's progress dialog.
    const stream = (directory: string, runID: string, command: "git" | "gh", args: string[]) =>
      new Promise<GitResult>((resolve) => {
        let output = ""
        const child =
          command === "git"
            ? spawn("git", ["-C", directory, ...args], { env: GIT_ENV })
            : spawn("gh", args, { cwd: directory, env: { ...GIT_ENV, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } })
        const timer = setTimeout(() => child.kill(), NETWORK_TIMEOUT_MS)
        const onData = (chunk: Buffer) => {
          const text = chunk.toString()
          output += text
          emit(runID, text)
        }
        child.stdout.on("data", onData)
        child.stderr.on("data", onData)
        const finish = (ok: boolean, extra?: string) => {
          clearTimeout(timer)
          resolve({ ok, output: extra ? `${output}${extra}` : output })
        }
        child.on("error", (error) =>
          finish(
            false,
            (error as NodeJS.ErrnoException).code === "ENOENT"
              ? `\n${command} is not installed or not on the PATH.`
              : `\n${error.message}`,
          ),
        )
        child.on("close", (code, signal) => finish(code === 0, signal ? `\nStopped (${signal}).` : undefined))
      })

    const run = async (directory: string, runID: string, args: string[]): Promise<GitResult> => {
      if (!isAbsolute(directory)) return { ok: false, output: "Not an absolute path." }
      if (busy.has(directory)) return { ok: false, output: "Another git action is still running here." }
      busy.add(directory)
      try {
        return await stream(directory, runID, "git", args)
      } finally {
        busy.delete(directory)
      }
    }

    const samePath = async (a: string, b: string) => {
      const [left, right] = await Promise.all([realpath(a).catch(() => a), realpath(b).catch(() => b)])
      return left === right
    }

    // Checks a PR out in a clean folder for review: refuses uncommitted changes and branches open in other
    // worktrees, checks out with `gh` (which handles forks and unfetched branches), then fetches the PR's base so the
    // Changes panel can compare against it.
    const reviewCheckout = async (
      directory: string,
      runID: string,
      repo: string,
      number: number,
    ): Promise<ReviewCheckout> => {
      const origin = await repoOf(directory)
      if (!origin || origin.toLowerCase() !== repo.toLowerCase()) {
        return { ok: false, reason: "mismatch", output: origin ?? "" }
      }
      const status = await capture(directory, ["status", "--porcelain", "--untracked-files=normal"])
      if (status === undefined) return { ok: false, reason: "error", output: "Couldn't read git status." }
      if (status.trim()) return { ok: false, reason: "dirty", output: status.trim() }

      const info = await reviewPullRequest(repo, number)
      if (!info.ok) return { ok: false, reason: "error", output: info.message }
      const pr = info.pr
      const branch = reviewBranchName(pr.branch, info.headOwner)
      // for-each-ref also matches refs below the pattern (`a` lists `a/b`), so keep only the exact branch.
      const ref = `refs/heads/${branch}`
      const worktree = (await capture(directory, ["for-each-ref", "--format=%(refname)%00%(worktreepath)", ref]))
        ?.split("\n")
        .map((line) => line.split("\0"))
        .find(([name]) => name === ref)?.[1]
      if (worktree && !(await samePath(worktree, directory))) {
        return { ok: false, reason: "worktree", output: "", branch, worktree }
      }

      const checkout = await stream(directory, runID, "gh", [
        "pr",
        "checkout",
        String(number),
        "--repo",
        repo,
        "--branch",
        branch,
      ])
      if (!checkout.ok) return { ok: false, reason: "error", output: checkout.output, branch }
      // A missing or protected base only costs the precise comparison, so a failed fetch doesn't fail the review.
      const fetched = await stream(directory, runID, "git", [
        "fetch",
        "--quiet",
        "origin",
        `+refs/heads/${pr.base}:refs/remotes/origin/${pr.base}`,
      ])
      // Only the base was fetched, so the next background fetch still runs on schedule.
      if (fetched.ok) await resumeFetching(directory, false)
      return { ok: true, output: checkout.output, branch, base: pr.base }
    }
  },
})
