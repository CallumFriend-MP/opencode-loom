import { execFile, spawn } from "node:child_process"
import { realpath } from "node:fs/promises"
import { isAbsolute, resolve as resolvePath } from "node:path"
import { Plugin } from "@opencode/plugin"
import {
  approvePullRequest,
  branchPullRequests,
  commentPullRequest,
  commentPullRequestLines,
  folderRepos,
  markPullRequestReady,
  updatePullRequestBranch,
  mergePullRequest,
  olderConversation,
  pullRequestDetails,
  pullRequestList,
  pullRequests,
  pullRequestsByRef,
  pullRequestStatuses,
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
  fileImage,
  listChanges,
  rangeFiles,
  revert,
  stage,
  unstage,
} from "./changes"
import {
  linearAuth,
  linearAvailable,
  linearSignIn,
  linearSignInCancel,
  linearSignInComplete,
  linearSignInStatus,
  linearSprint,
  linearTeams,
} from "./linear"
import { DEFAULT_COMMIT_INSTRUCTIONS } from "./prompts"
import {
  type AgentPr,
  type ConversationCursors,
  type DiffMode,
  type GitBranch,
  type GitResult,
  type GitState,
  Loom,
  type ReviewCheckout,
  type SprintPullRequests,
  type SprintTicket,
} from "./rpc"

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

// The branch a linked worktree was made for. Its HEAD log starts without naming one, so it's the branch the oldest
// recorded switch left, or the checked-out branch when the worktree has never switched. Only an existing local branch
// counts.
const SWITCH = /^checkout: moving from (.+) to .+$/
const worktreeHome = (reflog: string, current: string | undefined, branches: GitBranch[]) => {
  const local = (name: string | undefined) =>
    !!name && branches.some((branch) => !branch.remote && branch.name === name)
  const switches = reflog
    .split("\n")
    .map((line) => SWITCH.exec(line)?.[1])
    .filter((name): name is string => !!name)
  if (switches.length === 0) return local(current) ? current : undefined
  // Oldest first; a worktree made detached left a commit, not a branch.
  return switches.reverse().find(local)
}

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

const PR_URL = /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/i
const PR_SHORT = /^([\w.-]+)\/([\w.-]+)#(\d+)$/

// A GitHub pull request URL or `owner/repo#number`.
const parsePrReference = (text: string) => {
  const match = PR_URL.exec(text) ?? PR_SHORT.exec(text.trim())
  return match ? { repo: `${match[1]}/${match[2]}`, number: Number(match[3]) } : undefined
}

const AGENT_PR_PREFIX = "agent-pr/"
const AGENT_PR_SESSIONS_KEPT = 200
const AGENT_PRS_PER_SESSION = 20
const MAX_SESSION_DEPTH = 10
// After a `gh pr create` that printed no PR link: when to ask `gh` for the branch's PR, from the call's end.
const PR_WATCH_DELAYS_MS = [10_000, 30_000, 60_000, 120_000, 300_000, 600_000]
// GitHub's clock and ours may disagree a little about when the PR was created.
const CREATED_SLACK_MS = 60_000

// The open PR of the branch checked out in `directory`, if `gh` finds one.
const currentBranchPr = (directory: string) =>
  new Promise<{ repo: string; number: number; created: number } | undefined>((done) => {
    execFile(
      "gh",
      ["pr", "view", "--json", "url,createdAt,state"],
      { cwd: directory, timeout: STATUS_TIMEOUT_MS, env: { ...GIT_ENV, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } },
      (error, stdout) => {
        if (error) return done(undefined)
        try {
          const view = JSON.parse(stdout) as { url?: string; createdAt?: string; state?: string }
          const pr = view.url && view.state === "OPEN" ? parsePrReference(view.url) : undefined
          done(pr && view.createdAt ? { ...pr, created: Date.parse(view.createdAt) } : undefined)
        } catch {
          done(undefined)
        }
      },
    )
  })

// False when GitHub says there's no such PR (an issue's number, say); undefined when `gh` can't tell, e.g. it isn't
// installed or signed in, so the PR is shown anyway. Asks GraphQL directly: `gh pr view` also accepts issue numbers.
const PR_EXISTS_QUERY =
  "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){number}}}"
const prExists = (pr: { repo: string; number: number }) =>
  new Promise<boolean | undefined>((done) => {
    const [owner, name] = pr.repo.split("/")
    execFile(
      "gh",
      [
        "api",
        "graphql",
        "-f",
        `query=${PR_EXISTS_QUERY}`,
        "-f",
        `owner=${owner}`,
        "-f",
        `name=${name}`,
        "-F",
        `number=${pr.number}`,
      ],
      { timeout: STATUS_TIMEOUT_MS, env: { ...GIT_ENV, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } },
      (error, stdout, stderr) => {
        if (!error) return done(true)
        done(/Could not resolve to a (PullRequest|Repository)/i.test(`${stderr}${stdout}`) ? false : undefined)
      },
    )
  })

const GH_PR_CREATE = /\bgh\s+pr\s+(create|new)\b/
// MCP tools such as GitHub's `create_pull_request`, possibly behind a server prefix (`github_`, `github.`). Anchored so
// review tools such as `create_pull_request_review`, whose results link the reviewed PR, don't count.
const CREATE_PR_TOOL = /(^|[_.])(create_?pull_?request|pull_?request_?create)(_with_copilot)?$/i

// The text a tool returned, from its content parts and structured output.
const resultText = (result: {
  output?: unknown
  content?: string | ReadonlyArray<{ type: string; text?: string }>
}) => {
  const parts: string[] = []
  if (typeof result.content === "string") parts.push(result.content)
  else for (const part of result.content ?? []) if (part.type === "text" && part.text) parts.push(part.text)
  if (typeof result.output === "string") parts.push(result.output)
  else if (result.output !== undefined) parts.push(JSON.stringify(result.output))
  return parts.join("\n")
}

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
        const [current, locals, remotes, remoteHead, dirs, reflog] = await Promise.all([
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
          capture(directory, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], context.signal),
          capture(
            directory,
            ["rev-parse", "--absolute-git-dir", "--path-format=absolute", "--git-common-dir"],
            context.signal,
          ),
          capture(directory, ["reflog", "--format=%gs", "HEAD"], context.signal),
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
        const defaultBranch = remoteHead?.trim().replace(/^origin\//, "")
        const [gitDir, commonDir] = (dirs ?? "").trim().split("\n")
        const home =
          gitDir && commonDir && gitDir !== commonDir ? worktreeHome(reflog ?? "", head, branches) : undefined
        return {
          branches,
          ...(head ? { current: head } : {}),
          ...(defaultBranch ? { defaultBranch } : {}),
          ...(home ? { home } : {}),
        }
      },

      gitChanges: (input, context) => {
        const { directory, since } = input as { directory: string; since?: string }
        if (!isAbsolute(directory)) throw new Error("Not an absolute path.")
        return listChanges(directory, context.signal, since)
      },

      gitCommits: (input, context) => {
        const { directory, base, baseSha } = input as { directory: string; base?: string; baseSha?: string }
        if (!isAbsolute(directory)) throw new Error("Not an absolute path.")
        return branchCommits(directory, context.signal, base, baseSha)
      },

      gitRangeFiles: async (input, context) => {
        const { directory, from, to } = input as { directory: string; from: string; to: string }
        if (!isAbsolute(directory)) throw new Error("Not an absolute path.")
        return rangeFiles(directory, from, to, context.signal)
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

      gitFileImage: (input, context) => {
        const value = input as {
          directory: string
          path: string
          oldPath?: string
          mode: DiffMode
          untracked: boolean
          from?: string
          to?: string
        }
        if (!isAbsolute(value.directory)) throw new Error("Not an absolute path.")
        return fileImage(value, context.signal)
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
        void registration.events.emit("changed", { directory })
        if (result.ok) await resumeFetching(directory, true)
        return result
      },

      gitPush: async (input) => {
        const { directory, runID } = input as { directory: string; runID: string }
        const result = await run(directory, runID, ["push", "--progress"])
        void registration.events.emit("changed", { directory })
        if (result.ok) await resumeFetching(directory, false)
        return result
      },

      githubOlderConversation: (input) => {
        const { repo, number, cursors } = input as { repo: string; number: number; cursors: ConversationCursors }
        return olderConversation(repo, number, cursors)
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

      githubUpdateBranch: (input) => updatePullRequestBranch(input as Parameters<typeof updatePullRequestBranch>[0]),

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

      githubPullRequestList: (input) => {
        const { directories, only } = input as { directories: string[]; only: "mine" | "requested" }
        return pullRequestList(
          directories.filter((directory) => isAbsolute(directory)).slice(0, MAX_DIRECTORIES),
          only === "requested" ? "requested" : "mine",
        )
      },

      linearAvailable: async () => ({ available: await linearAvailable(ctx) }),

      linearTeams: (input) => linearTeams(ctx, !!(input as { fresh?: boolean }).fresh),

      linearAuth: () => linearAuth(ctx),

      linearSignIn: () => linearSignIn(ctx),

      linearSignInStatus: (input) => linearSignInStatus(ctx, (input as { attemptID: string }).attemptID),

      linearSignInComplete: async (input) => {
        const { attemptID, code } = input as { attemptID: string; code: string }
        try {
          await linearSignInComplete(ctx, attemptID, code.trim())
          return { ok: true, output: "" }
        } catch (error) {
          return { ok: false, output: error instanceof Error ? error.message : String(error) }
        }
      },

      linearSignInCancel: async (input) => {
        await linearSignInCancel(ctx, (input as { attemptID: string }).attemptID)
        return {}
      },

      // Linear's tickets come from the shared cache in linear.ts; their PRs are looked up fresh, since their review
      // state and checks are what the list is for.
      linearSprintPrs: async (input): Promise<SprintPullRequests> => {
        const { directories, force, hiddenTeams, poll } = input as {
          directories: string[]
          force?: boolean
          hiddenTeams?: string[]
          poll?: boolean
        }
        const [sprint, { folders }] = await Promise.all([
          linearSprint(ctx, !!force, hiddenTeams ?? [], !!poll),
          folderRepos(directories.filter((directory) => isAbsolute(directory)).slice(0, MAX_DIRECTORIES)),
        ])
        if (sprint.status !== "ok")
          return { status: sprint.status, message: sprint.message, cycles: [], tickets: [], folders }
        // Polls while the list fills in reuse the PRs looked up a moment ago, so only newly found ones go to GitHub.
        const found = await pullRequestsByRef(
          sprint.tickets.flatMap((ticket) => ticket.prs),
          !!poll,
        )
        if (found.status !== "ok")
          return { status: found.status, message: found.message, cycles: sprint.cycles, tickets: [], folders }
        const byKey = new Map(found.prs.map((pr) => [`${pr.repo.toLowerCase()}#${pr.number}`, pr]))
        const tickets: SprintTicket[] = sprint.tickets.flatMap((ticket) => {
          // Only open PRs are listed; a ticket whose PRs are all merged or closed drops out.
          const prs = ticket.prs.flatMap((ref) => {
            const pr = byKey.get(`${ref.repo.toLowerCase()}#${ref.number}`)
            return pr?.state === "open" ? [pr] : []
          })
          return prs.length > 0 ? [{ ...ticket, prs }] : []
        })
        return {
          status: "ok",
          cycles: sprint.cycles,
          tickets,
          folders,
          at: sprint.at,
          ...(sprint.refreshing ? { refreshing: true } : {}),
          ...(sprint.refreshError ? { refreshError: sprint.refreshError } : {}),
        }
      },

      githubPullRequestStatuses: (input) => {
        const { ids } = input as { ids: string[] }
        return pullRequestStatuses(ids)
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
        const switched = async () => {
          if (!remote) return run(directory, runID, ["switch", branch])
          // A remote branch switches to its local counterpart, creating a tracking branch the first time.
          const local = branch.slice(branch.indexOf("/") + 1)
          const exists = await capture(directory, ["show-ref", "--verify", "--quiet", `refs/heads/${local}`])
          return exists === undefined
            ? run(directory, runID, ["switch", "--track", branch])
            : run(directory, runID, ["switch", local])
        }
        const result = await switched()
        void registration.events.emit("changed", { directory })
        return result
      },

      githubFolderRepos: async (input) => {
        const { directories } = input as { directories: string[] }
        const repos: Record<string, string> = {}
        await Promise.all(
          directories
            .filter((item) => isAbsolute(item))
            .map(async (item) => {
              const repo = await repoOf(item)
              if (repo) repos[item] = repo
            }),
        )
        return { repos }
      },

      agentPrs: async (input) => {
        const { sessionIDs } = input as { sessionIDs: string[] }
        const prs: Record<string, AgentPr[]> = {}
        await Promise.all(
          [...new Set(sessionIDs)].slice(0, MAX_DIRECTORIES).map(async (sessionID) => {
            const offers = await storedOffers(sessionID)
            if (offers.length > 0) prs[sessionID] = offers
          }),
        )
        return { prs }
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

    // A subagent's session has no tab of its own, so its pull requests belong to the session the user started.
    const rootSession = async (sessionID: string) => {
      let id = sessionID
      for (let depth = 0; depth < MAX_SESSION_DEPTH; depth++) {
        const parent = await ctx.session
          .get({ sessionID: id })
          .then((session) => session.parentID)
          .catch(() => undefined)
        if (!parent) break
        id = parent
      }
      return id
    }

    // Each session's recent offers are stored so a window that missed the live event (closed, still connecting, or
    // without the session's tab) can still act on them later. A PR offered again replaces its earlier offer.
    const storedOffers = async (sessionID: string) =>
      ((await ctx.storage.get(`${AGENT_PR_PREFIX}${sessionID}`)) as { prs?: AgentPr[] } | undefined)?.prs ?? []
    const showPr = async (sessionID: string, pr: { repo: string; number: number }, auto: boolean) => {
      const root = await rootSession(sessionID)
      const offer: AgentPr = { repo: pr.repo, number: pr.number, auto, at: Date.now() }
      const key = `${AGENT_PR_PREFIX}${root}`
      const fresh = await queued(key, async () => {
        const stored = await storedOffers(root)
        const same = (item: AgentPr) =>
          item.repo.toLowerCase() === offer.repo.toLowerCase() && item.number === offer.number
        // Noticing a PR the session already has, e.g. from a retried `gh pr create`, must not bring back a pill the
        // user dismissed. Asking to show it always offers it again.
        if (auto && stored.some(same)) return false
        const kept = stored.filter((item) => !same(item))
        await ctx.storage.set(key, { prs: [...kept, offer].slice(-AGENT_PRS_PER_SESSION), at: offer.at })
        return true
      })
      if (!fresh) return
      await registration.events.emit("openPr", { sessionID: root, ...offer })
      void pruneAgentPrs()
    }

    const pruneAgentPrs = async () => {
      const page = await ctx.storage.scan({ prefix: AGENT_PR_PREFIX, limit: 1_000 })
      if (page.entries.length <= AGENT_PR_SESSIONS_KEPT) return
      const at = (value: unknown) => (value as { at?: number } | undefined)?.at ?? 0
      const oldest = [...page.entries]
        .sort((a, b) => at(a.value) - at(b.value))
        .slice(0, page.entries.length - AGENT_PR_SESSIONS_KEPT)
      await Promise.all(oldest.map((entry) => ctx.storage.remove(entry.key)))
    }

    // `gh pr create --web`, or one run in the background, prints no PR link when the tool call ends. Asks `gh` a few
    // times for the PR of the branch checked out where the command ran, and offers it once one that new exists.
    const watchTimers = new Set<ReturnType<typeof setTimeout>>()
    const watchForPr = async (sessionID: string, workdir: string | undefined, since: number) => {
      const session = await ctx.session.get({ sessionID }).catch(() => undefined)
      const base = session?.location.directory
      const directory = workdir && isAbsolute(workdir) ? workdir : base && resolvePath(base, workdir ?? ".")
      if (!directory) return
      const check = async (attempt: number) => {
        const found = await currentBranchPr(directory)
        if (found && found.created >= since - CREATED_SLACK_MS) return void showPr(sessionID, found, true)
        const delay = PR_WATCH_DELAYS_MS[attempt + 1]
        if (delay === undefined) return
        const timer = setTimeout(() => {
          watchTimers.delete(timer)
          void check(attempt + 1)
        }, delay)
        watchTimers.add(timer)
      }
      const timer = setTimeout(() => {
        watchTimers.delete(timer)
        void check(0)
      }, PR_WATCH_DELAYS_MS[0])
      watchTimers.add(timer)
    }

    await ctx.tool.transform((editor) => {
      editor.add({
        name: "show_pull_request",
        description:
          "Opens a GitHub pull request in the PR panel beside this session in OpenCode Desktop, so the user can follow its checks, reviews and comments. Call it after creating or pushing to a pull request, or when the user asks to see one.",
        input: {
          type: "object",
          properties: {
            pullRequest: {
              type: "string",
              description: "The pull request's URL, or owner/repo#number.",
            },
          },
          required: ["pullRequest"],
          additionalProperties: false,
        },
        options: { codemode: false },
        execute: async (input, context) => {
          const pr = parsePrReference((input as { pullRequest: string }).pullRequest)
          if (!pr) return { content: "Expected a GitHub pull request URL or owner/repo#number." }
          if ((await prExists(pr)) === false) {
            return { content: `${pr.repo}#${pr.number} isn't a pull request (it may be an issue, or not exist).` }
          }
          await showPr(context.sessionID, pr, false)
          return {
            content: `Added ${pr.repo}#${pr.number} as a PR tab beside this session. If OpenCode Desktop isn't open, the tab appears when the user opens this session there.`,
          }
        },
      })
    })

    // Offers pull requests the agent creates through `gh` or a GitHub MCP tool, without being asked.
    const started = new Map<string, number>()
    await ctx.tool.hook("execute.before", (event) => {
      // Interrupted calls never reach execute.after.
      if (started.size > 1_000) started.clear()
      started.set(event.id, Date.now())
    })
    await ctx.tool.hook("execute.after", (event) => {
      const since = started.get(event.id) ?? Date.now()
      started.delete(event.id)
      const input = event.input as { command?: unknown; workdir?: unknown } | undefined
      if ((event.tool === "shell" || event.tool === "bash") && typeof input?.command === "string") {
        if (!GH_PR_CREATE.test(input.command)) return
        // `gh pr create` prints the new PR's URL last. When it refuses a duplicate it fails, printing the existing
        // PR's URL, so a failed call is read too; a failure without a URL created nothing to watch for.
        const text = event.status === "completed" ? resultText(event.result) : event.error.message
        const urls = text.match(new RegExp(PR_URL.source, "gi"))
        const pr = urls ? parsePrReference(urls[urls.length - 1]!) : undefined
        if (pr) return void showPr(event.sessionID, pr, true)
        if (event.status !== "completed") return
        return void watchForPr(event.sessionID, typeof input.workdir === "string" ? input.workdir : undefined, since)
      }
      if (event.status !== "completed" || !CREATE_PR_TOOL.test(event.tool)) return
      const pr = parsePrReference(resultText(event.result))
      if (pr) void showPr(event.sessionID, pr, true)
    })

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

    return () => {
      for (const timer of watchTimers) clearTimeout(timer)
      watchTimers.clear()
    }
  },
})
