import { execFile } from "node:child_process"
import type { PullRequest, PullRequestDetails, PullRequests } from "./rpc"

const TIMEOUT_MS = 30_000
const MAX_PRS = 50
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", NO_COLOR: "1" }

type Output = { code: number | string; stdout: string; stderr: string }

const run = (command: string, args: string[]) =>
  new Promise<Output>((resolve) => {
    execFile(command, args, { timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024, env: ENV }, (error, stdout, stderr) => {
      const code = error ? ((error as NodeJS.ErrnoException).code ?? 1) : 0
      resolve({ code, stdout: String(stdout), stderr: String(stderr) })
    })
  })

// "git@github.com:owner/repo.git", "https://github.com/owner/repo(.git)" and "ssh://git@github.com/owner/repo".
const githubRepo = (url: string) => {
  const match = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim())
  return match ? `${match[1]}/${match[2]}` : undefined
}

const repos = new Map<string, string | null>()
const repoOf = async (directory: string) => {
  if (repos.has(directory)) return repos.get(directory) ?? undefined
  const output = await run("git", ["-C", directory, "remote", "get-url", "origin"])
  const repo = output.code === 0 ? githubRepo(output.stdout) : undefined
  repos.set(directory, repo ?? null)
  return repo
}

const QUERY = `query($q: String!, $n: Int!) {
  search(query: $q, type: ISSUE, first: $n) {
    nodes {
      ... on PullRequest {
        number
        title
        url
        isDraft
        updatedAt
        headRefName
        reviewDecision
        repository { nameWithOwner }
        comments { totalCount }
        reviewThreads(first: 100) { nodes { isResolved comments { totalCount } } }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
}`

type Node = {
  number: number
  title: string
  url: string
  isDraft: boolean
  updatedAt: string
  headRefName: string
  reviewDecision: string | null
  repository: { nameWithOwner: string }
  comments: { totalCount: number }
  reviewThreads: { nodes: { isResolved: boolean; comments: { totalCount: number } }[] }
  commits: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] }
}

/** Open and draft pull requests the `gh` user authored in the GitHub repos behind these folders. */
export async function pullRequests(directories: readonly string[]): Promise<PullRequests> {
  const folders: Record<string, string[]> = {}
  for (const directory of directories) {
    const repo = await repoOf(directory)
    if (repo) folders[repo] = [...(folders[repo] ?? []), directory]
  }
  const list = Object.keys(folders).sort()
  if (list.length === 0) return { status: "ok", repos: [], folders, prs: [] }

  const search = ["is:pr", "is:open", "author:@me", ...list.map((repo) => `repo:${repo}`)].join(" ")
  const output = await run("gh", ["api", "graphql", "-f", `query=${QUERY}`, "-f", `q=${search}`, "-F", `n=${MAX_PRS}`])
  if (output.code === "ENOENT") return { status: "missing", repos: list, folders, prs: [] }
  if (output.code !== 0) {
    const message = `${output.stderr}\n${output.stdout}`.trim()
    const loggedOut = /gh auth login|not logged in|authentication|HTTP 401|bad credentials/i.test(message)
    return { status: loggedOut ? "logged-out" : "error", message, repos: list, folders, prs: [] }
  }

  const nodes = (JSON.parse(output.stdout) as { data: { search: { nodes: Partial<Node>[] } } }).data.search.nodes
  const prs: PullRequest[] = nodes
    .filter((node): node is Node => typeof node.number === "number")
    .map((node) => {
      const threads = node.reviewThreads.nodes
      return {
        repo: node.repository.nameWithOwner,
        number: node.number,
        title: node.title,
        url: node.url,
        draft: node.isDraft,
        branch: node.headRefName,
        updated: Date.parse(node.updatedAt),
        review: node.reviewDecision ?? "",
        checks: node.commits.nodes[0]?.commit.statusCheckRollup?.state ?? "",
        comments: node.comments.totalCount + threads.reduce((sum, thread) => sum + thread.comments.totalCount, 0),
        unresolved: threads.filter((thread) => !thread.isResolved).length,
      }
    })
    .sort((a, b) => b.updated - a.updated)
  return { status: "ok", repos: list, folders, prs }
}

const DETAILS_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number
      title
      url
      isDraft
      state
      createdAt
      updatedAt
      headRefName
      baseRefName
      additions
      deletions
      changedFiles
      reviewDecision
      mergeable
      author { login }
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      reviewThreads(first: 100) {
        nodes {
          id
          isResolved
          isOutdated
          path
          line
          originalLine
          comments(first: 50) { nodes { databaseId author { login } body createdAt url } }
        }
      }
    }
  }
}`

type ThreadNode = {
  id: string
  isResolved: boolean
  isOutdated: boolean
  path: string
  line: number | null
  originalLine: number | null
  comments: {
    nodes: { databaseId: number; author: { login: string } | null; body: string; createdAt: string; url: string }[]
  }
}

/** One pull request with its unresolved review threads. */
export async function pullRequestDetails(repo: string, number: number): Promise<PullRequestDetails> {
  const [owner, name] = repo.split("/")
  if (!owner || !name || !Number.isInteger(number)) return { status: "error", message: "Invalid pull request" }
  const output = await run("gh", [
    "api",
    "graphql",
    "-f",
    `query=${DETAILS_QUERY}`,
    "-f",
    `owner=${owner}`,
    "-f",
    `name=${name}`,
    "-F",
    `number=${number}`,
  ])
  if (output.code === "ENOENT") return { status: "missing" }
  if (output.code !== 0) {
    const message = `${output.stderr}\n${output.stdout}`.trim()
    const loggedOut = /gh auth login|not logged in|authentication|HTTP 401|bad credentials/i.test(message)
    return { status: loggedOut ? "logged-out" : "error", message }
  }
  const pr = (JSON.parse(output.stdout) as { data: { repository: { pullRequest: Record<string, any> | null } } }).data
    .repository.pullRequest
  if (!pr) return { status: "error", message: "Pull request not found" }
  const threads = (pr.reviewThreads.nodes as ThreadNode[])
    .filter((thread) => !thread.isResolved)
    .map((thread) => ({
      id: thread.id,
      replyTo: thread.comments.nodes[0]?.databaseId ?? 0,
      path: thread.path,
      line: thread.line ?? thread.originalLine ?? 0,
      outdated: thread.isOutdated,
      comments: thread.comments.nodes.map((comment) => ({
        author: comment.author?.login ?? "ghost",
        body: comment.body,
        created: Date.parse(comment.createdAt),
        url: comment.url,
      })),
    }))
  return {
    status: "ok",
    pr: {
      repo,
      number: pr.number,
      title: pr.title,
      url: pr.url,
      author: pr.author?.login ?? "ghost",
      draft: pr.isDraft,
      state: pr.state,
      created: Date.parse(pr.createdAt),
      updated: Date.parse(pr.updatedAt),
      branch: pr.headRefName,
      base: pr.baseRefName,
      additions: pr.additions,
      deletions: pr.deletions,
      files: pr.changedFiles,
      review: pr.reviewDecision ?? "",
      mergeable: pr.mergeable ?? "",
      checks: pr.commits.nodes[0]?.commit.statusCheckRollup?.state ?? "",
      threads,
    },
  }
}
