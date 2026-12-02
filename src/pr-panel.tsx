import { createEffect, createMemo, createSignal, For, onCleanup, Show, type JSX } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import type { RpcClient } from "@opencode/client"
import type { Context, IconName } from "@opencode/plugin/gui"
import { highlightLines, languageOf } from "./highlight"
import type { PromptKey, PromptVars } from "./prompts"
import type { GitResult, Loom, PrCheck, PrConversationComment, PullRequestDetails, ReviewThread } from "./rpc"

type Rpc = RpcClient<typeof Loom>
type Details = NonNullable<PullRequestDetails["pr"]>
type LoadError = { status: "missing" | "logged-out" | "error"; message?: string }
export type MergeMethod = "merge" | "squash" | "rebase"
type PrTab = "threads" | "checks" | "conversation" | "description"

// Polls only while the panel is on screen, focused, and the PR is still open.
const POLL_MS = 30_000
const TICK_MS = 60_000
const HUNK_TAIL_LINES = 3
const SEARCH_THRESHOLD = 4
const WIDE_WIDTH = 720
const BOT_CLAMP_CHARS = 220
const BOT_CLAMP_LINES = 4

const relative = (time: number, now: number) => {
  if (!Number.isFinite(time) || time <= 0) return ""
  const minutes = Math.floor((now - time) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

const formatDuration = (seconds?: number) => {
  if (seconds === undefined) return ""
  if (seconds < 60) return `${seconds}s`
  const mins = Math.floor(seconds / 60)
  const rem = seconds % 60
  return rem ? `${mins}m ${rem}s` : `${mins}m`
}

const isLongBotComment = (body: string) => body.length > BOT_CLAMP_CHARS || body.split("\n").length > BOT_CLAMP_LINES

const TEST_COLOR = "#e37933"
const EXTENSION_BADGES: Record<string, { label: string; color: string }> = {
  ts: { label: "TS", color: "#519aba" },
  mts: { label: "TS", color: "#519aba" },
  cts: { label: "TS", color: "#519aba" },
  tsx: { label: "TS", color: "#519aba" },
  js: { label: "JS", color: "#cbcb41" },
  mjs: { label: "JS", color: "#cbcb41" },
  cjs: { label: "JS", color: "#cbcb41" },
  jsx: { label: "JS", color: "#519aba" },
  json: { label: "{}", color: "#cbcb41" },
  jsonc: { label: "{}", color: "#cbcb41" },
  md: { label: "M↓", color: "#519aba" },
  mdx: { label: "M↓", color: "#519aba" },
  html: { label: "<>", color: "#e37933" },
  css: { label: "#", color: "#519aba" },
  scss: { label: "#", color: "#f55385" },
  svg: { label: "SV", color: "#a074c4" },
  yml: { label: "Y", color: "#a074c4" },
  yaml: { label: "Y", color: "#a074c4" },
  toml: { label: "CF", color: "#6d8086" },
  sh: { label: "$", color: "#8dc149" },
  bash: { label: "$", color: "#8dc149" },
  sql: { label: "Q", color: "#f55385" },
  prisma: { label: "PR", color: "#519aba" },
  graphql: { label: "GQ", color: "#f55385" },
  py: { label: "PY", color: "#519aba" },
  go: { label: "GO", color: "#519aba" },
  rs: { label: "RS", color: "#e37933" },
  rb: { label: "RB", color: "#cc3e44" },
  java: { label: "JV", color: "#cc3e44" },
  kt: { label: "KT", color: "#e37933" },
  swift: { label: "SW", color: "#e37933" },
  php: { label: "PH", color: "#a074c4" },
  c: { label: "C", color: "#519aba" },
  h: { label: "H", color: "#a074c4" },
  cpp: { label: "C+", color: "#519aba" },
  cs: { label: "C#", color: "#8dc149" },
  vue: { label: "VU", color: "#8dc149" },
  svelte: { label: "SV", color: "#cc3e44" },
  tf: { label: "TF", color: "#a074c4" },
  proto: { label: "PB", color: "#519aba" },
  dockerfile: { label: "DK", color: "#519aba" },
  lock: { label: "LK", color: "#6d8086" },
}

const isTestPath = (path: string) => {
  const lower = path.toLowerCase()
  const name = lower.split("/").pop() ?? lower
  return (
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(name) ||
    /_test\.(go|py|rs)$/.test(name) ||
    /^test_.*\.py$/.test(name) ||
    /_spec\.rb$/.test(name) ||
    /(?:test|spec)\.(java|kt|swift)$/.test(name) ||
    /(^|\/)__tests__\//.test(lower)
  )
}

const badgeOf = (path: string) => {
  const name = (path.split("/").pop() ?? path).toLowerCase()
  const test = isTestPath(path)
  if (name === "dockerfile" || name.startsWith("dockerfile.")) return EXTENSION_BADGES.dockerfile
  if (name === "makefile") return { label: "MK", color: "#e37933" }
  if (name.startsWith(".env")) return EXTENSION_BADGES.env ?? { label: "EN", color: "#cbcb41" }
  const ext = name.includes(".") ? (name.split(".").pop() ?? "") : ""
  const base = EXTENSION_BADGES[ext] ?? { label: ext.slice(0, 2).toUpperCase() || "·", color: "#8b949e" }
  return test ? { label: base.label, color: TEST_COLOR } : base
}

const splitPath = (path: string) => {
  const index = path.lastIndexOf("/")
  return index === -1 ? { dir: "", name: path } : { dir: path.slice(0, index + 1), name: path.slice(index + 1) }
}

type HunkLine = { kind: "ctx" | "add" | "del"; num?: number; text: string }

/** Extracts the trailing lines of a GitHub diffHunk with their line numbers for inline thread context. */
const parseHunkTail = (hunk: string): HunkLine[] => {
  if (!hunk) return []
  const out: HunkLine[] = []
  let oldLine = 0
  let newLine = 0
  let inHunk = false
  for (const raw of hunk.split("\n")) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
    if (header) {
      oldLine = Number(header[1])
      newLine = Number(header[2])
      inHunk = true
      continue
    }
    if (!inHunk || raw.startsWith("\\")) continue
    if (raw.startsWith("+")) out.push({ kind: "add", num: newLine++, text: raw.slice(1) })
    else if (raw.startsWith("-")) out.push({ kind: "del", num: oldLine++, text: raw.slice(1) })
    else if (raw.startsWith(" ")) {
      oldLine++
      out.push({ kind: "ctx", num: newLine++, text: raw.slice(1) })
    }
  }
  return out.slice(-HUNK_TAIL_LINES)
}

// The commands an agent needs to reply to and resolve a thread through the `gh` CLI.
const handles = (pr: { repo: string; number: number }, thread: ReviewThread) =>
  [
    `Reply: gh api repos/${pr.repo}/pulls/${pr.number}/comments/${thread.replyTo}/replies -f body='<reply>'`,
    `Resolve: gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: "${thread.id}"}) { thread { isResolved } } }'`,
  ].join("\n")

// The thread as the model reads it, inside a quote: where it is, then each comment with its author.
const threadText = (thread: ReviewThread) =>
  [
    `File: ${thread.path}${thread.line ? `:${thread.line}` : ""}${thread.outdated ? " (outdated: the code has changed since)" : ""}`,
    ...thread.comments.map((comment) => `@${comment.author} (${comment.url}):\n${comment.body.trim()}`),
  ].join("\n\n")

/** A side-panel tab with one pull request: its status, checks, reviewers, review threads, and conversation. */
export type PrTarget = { repo: string; number: number }

export function createPrPanel(
  ctx: Context,
  deps: {
    rpc: () => Rpc | undefined
    /** The pull request shown for each session, kept across reloads. */
    targetOf: (sessionID: string) => PrTarget | undefined
    /** The folder's checked-out branch, if known. */
    branchOf: (directory: string) => string | undefined
    checkoutBranch: (directory: string, branch: string) => void
    /** The folder's checked-out commit and its distance from the upstream branch, as of the last status check. */
    gitStateOf: (directory: string) => { head?: string; ahead?: number; behind?: number } | undefined
    pull: (directory: string) => void
    /** The merge method last used in a repo, remembered across reloads. */
    mergeMethodOf: (repo: string) => MergeMethod | undefined
    setMergeMethod: (repo: string, method: MergeMethod) => void
    openChanges: (sessionID: string, path?: string, options?: { commits?: boolean }) => void
    /** An agent prompt: the user's version from settings, else the default. */
    prompt: (key: PromptKey, vars?: PromptVars) => string
    icons: {
      expand: IconName
      collapse: IconName
      changes: IconName
      filter: IconName
      pr: IconName
      prMerged: IconName
    }
  },
) {
  const ui = ctx.ui
  const panelKey = `${ctx.id}:pr`

  function View(props: { sessionID: string; directory: string }): JSX.Element {
    const target = () => deps.targetOf(props.sessionID)
    // Reconciled by stable id so 30s polls update in place without remounting threads or stealing reply focus.
    const [prStore, setPrStore] = createStore<{ data?: Details }>({})
    const pr = () => prStore.data
    const [loadError, setLoadError] = createSignal<LoadError>()
    const [loading, setLoading] = createSignal(false)
    const [expanded, setExpanded] = createSignal(false)
    const [activeTab, setActiveTab] = createSignal<PrTab>("threads")
    const [moreOpen, setMoreOpen] = createSignal(false)
    const [filterOpen, setFilterOpen] = createSignal(false)
    const [blockersOpen, setBlockersOpen] = createSignal(false)
    const [searchOpen, setSearchOpen] = createSignal(false)
    const [copiedBranch, setCopiedBranch] = createSignal(false)
    const [copiedPath, setCopiedPath] = createSignal<string>()
    const [showPassedChecks, setShowPassedChecks] = createSignal(false)
    const [showResolved, setShowResolved] = createSignal(false)
    const [hideOutdated, setHideOutdated] = createSignal(false)
    const [threadQuery, setThreadQuery] = createSignal("")
    const [collapsedFiles, setCollapsedFiles] = createStore<Record<string, boolean>>({})
    const [expandedBots, setExpandedBots] = createStore<Record<string, boolean>>({})
    const [busyThreads, setBusyThreads] = createStore<Record<string, boolean>>({})
    const [replyingId, setReplyingId] = createSignal<string>()
    const [replyBody, setReplyBody] = createSignal("")
    const [composingConvo, setComposingConvo] = createSignal(false)
    const [convoBody, setConvoBody] = createSignal("")
    const [postingConvo, setPostingConvo] = createSignal(false)
    const [markingReady, setMarkingReady] = createSignal(false)
    const [approving, setApproving] = createSignal(false)
    const [requestingChanges, setRequestingChanges] = createSignal(false)
    const [now, setNow] = createSignal(Date.now())
    const [wide, setWide] = createSignal(false)
    const [activeFile, setActiveFile] = createSignal<string>()
    const [scrolling, setScrolling] = createSignal(false)
    const [fadeTop, setFadeTop] = createSignal(false)
    const [fadeBottom, setFadeBottom] = createSignal(false)

    let root: HTMLDivElement | undefined
    let scrollEl: HTMLDivElement | undefined
    let scrollTimer: ReturnType<typeof setTimeout> | undefined
    let restoreWidth: number | undefined
    const fileSections = new Map<string, HTMLElement>()
    const submitShortcut =
      ctx.desktop?.os === "macos" || (typeof navigator !== "undefined" && /Mac/i.test(navigator.platform))
        ? "⌘↵"
        : "Ctrl+↵"

    const observeRoot = (el: HTMLDivElement) => {
      root = el
      const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= WIDE_WIDTH))
      observer.observe(el)
      onCleanup(() => observer.disconnect())
    }

    const updateScrollEdges = (el?: HTMLDivElement) => {
      const box = el ?? scrollEl
      if (!box) return
      setFadeTop(box.scrollTop > 4)
      setFadeBottom(box.scrollTop + box.clientHeight < box.scrollHeight - 4)
    }

    const observeScroll = (el: HTMLDivElement) => {
      scrollEl = el
      queueMicrotask(() => updateScrollEdges(el))
      const observer = new ResizeObserver(() => updateScrollEdges(el))
      observer.observe(el)
      onCleanup(() => observer.disconnect())
    }

    const switchTab = (tab: PrTab) => {
      setActiveTab(tab)
      setMoreOpen(false)
      setFilterOpen(false)
    }

    const onScroll = (event: Event) => {
      const box = event.currentTarget as HTMLDivElement
      updateScrollEdges(box)
      if (activeTab() === "threads") {
        let topFile = groupPaths()[0]
        for (const path of groupPaths()) {
          const section = fileSections.get(path)
          if (section && section.offsetTop <= box.scrollTop + 24) topFile = path
        }
        if (topFile && topFile !== activeFile()) setActiveFile(topFile)
      }
      setScrolling(true)
      if (scrollTimer) clearTimeout(scrollTimer)
      scrollTimer = setTimeout(() => setScrolling(false), 700)
    }

    const closePopovers = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) {
        setMoreOpen(false)
        setFilterOpen(false)
        return
      }
      if (!event.target.closest(".wpr-more")) setMoreOpen(false)
      if (!event.target.closest(".wpr-filter")) setFilterOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (moreOpen()) setMoreOpen(false)
      if (filterOpen()) setFilterOpen(false)
    }
    document.addEventListener("pointerdown", closePopovers, true)
    document.addEventListener("keydown", onKeyDown, true)
    onCleanup(() => {
      if (scrollTimer) clearTimeout(scrollTimer)
      document.removeEventListener("pointerdown", closePopovers, true)
      document.removeEventListener("keydown", onKeyDown, true)
    })

    const visible = () => {
      const current = ctx.sessions.current()
      return !!current && current.id === props.sessionID && ctx.layout.state(panelKey, current) === "visible"
    }
    const collapse = () => {
      if (!expanded()) return
      setExpanded(false)
      if (restoreWidth !== undefined) {
        ctx.layout.side.resize(panelKey, restoreWidth)
        restoreWidth = undefined
      }
    }
    const toggleExpanded = () => {
      if (expanded()) {
        collapse()
        return
      }
      setExpanded(true)
      const supported = !!document.querySelector('[data-pane-row] > [data-slot="session-chat-panel"]')
      if (supported) return
      restoreWidth = ctx.layout.side.width(panelKey)
      ctx.layout.side.resize(panelKey, 4_000)
    }
    createEffect(() => {
      if (!visible()) collapse()
    })
    onCleanup(collapse)

    // Comments present at the first load of this PR; anything that arrives later is marked new.
    let seen: Set<string> | undefined
    const [fresh, setFresh] = createSignal<ReadonlySet<string>>(new Set())
    let generation = 0
    const load = async (options?: { absorbThread?: string; absorbConvo?: boolean }) => {
      const rpc = deps.rpc()
      const currentTarget = target()
      if (!rpc || !currentTarget) return
      const current = ++generation
      setLoading(true)
      try {
        const next = (await rpc.githubPullRequest(currentTarget)) as PullRequestDetails
        if (current !== generation) return
        if (next.status === "ok" && next.pr) {
          // Comments the user just posted locally shouldn't light up as "New" on the immediate reload.
          if (options?.absorbThread && seen) {
            const own = next.pr.threads.find((thread) => thread.id === options.absorbThread)
            if (own) for (const comment of own.comments) seen.add(comment.url)
          }
          if (options?.absorbConvo && seen) {
            for (const comment of next.pr.conversation) seen.add(comment.url)
          }
          const urls = [
            ...next.pr.threads
              .filter((thread) => !thread.resolved)
              .flatMap((thread) => thread.comments.map((comment) => comment.url)),
            ...next.pr.conversation.map((comment) => comment.url),
          ]
          if (!seen) seen = new Set(urls)
          else setFresh(new Set(urls.filter((url) => !seen?.has(url))))
          setPrStore("data", reconcile(next.pr, { key: "id" }))
          setLoadError(undefined)
          queueMicrotask(() => updateScrollEdges())
        } else {
          setLoadError({
            status: next.status === "ok" ? "error" : next.status,
            message: next.message,
          })
        }
      } catch (cause) {
        if (current === generation) setLoadError({ status: "error", message: String(cause) })
      } finally {
        if (current === generation) setLoading(false)
      }
    }
    createEffect(() => {
      void target()?.number
      void target()?.repo
      seen = undefined
      setFresh(new Set<string>())
      setPrStore("data", undefined)
      setLoadError(undefined)
      setActiveTab("threads")
      setMoreOpen(false)
      setFilterOpen(false)
      setBlockersOpen(false)
      setSearchOpen(false)
      setShowPassedChecks(false)
      setShowResolved(false)
      setHideOutdated(false)
      setThreadQuery("")
      setCollapsedFiles(reconcile({}))
      setExpandedBots(reconcile({}))
      setActiveFile(undefined)
      setReplyingId(undefined)
      setReplyBody("")
      setComposingConvo(false)
      setConvoBody("")
      void load()
    })

    const closedOrMerged = () => {
      const state = pr()?.state
      return state === "MERGED" || state === "CLOSED"
    }

    // Side panels stay mounted while another tab is in front, so visibility is checked on each tick.
    const onScreen = () => !!root && root.checkVisibility() && !document.hidden && document.hasFocus()
    const pollTimer = setInterval(() => {
      if (onScreen() && !closedOrMerged()) void load()
    }, POLL_MS)
    const tickTimer = setInterval(() => {
      if (onScreen()) setNow(Date.now())
    }, TICK_MS)
    onCleanup(() => {
      clearInterval(pollTimer)
      clearInterval(tickTimer)
    })

    const markSeen = () => {
      for (const url of fresh()) seen?.add(url)
      setFresh(new Set<string>())
    }

    const composer = () => ctx.screen.current()?.composer
    const canAsk = () => !!composer()?.delivery() && !!composer()?.quotable()
    // Attaching only fills the message box, so it doesn't need the session to accept a message right now.
    const canAttach = () => !!composer()?.quotable()

    const sendQuote = (
      currentPr: Details,
      text: string,
      comment: string,
      icon: IconName = "comment",
      subject?: string,
    ) => {
      const box = composer()
      if (!box) return
      // Exit full-width Expand so the chat pane is visible when the agent replies.
      collapse()
      const commentID = `${ctx.id}:pr-${currentPr.number}-${Date.now()}`
      box.attach({
        type: "quote",
        commentID,
        text,
        comment,
        source: {
          label: `#${currentPr.number}`,
          icon,
          subject: subject ?? `pull request ${currentPr.repo}#${currentPr.number}`,
        },
      })
      box.send(commentID)
    }

    // Quotes a thread or comment into the message box without a prompt or sending, so the user writes their own.
    const attachQuote = (currentPr: Details, text: string, target: string) => {
      const box = composer()
      if (!box) return
      collapse()
      box.attach({
        type: "quote",
        commentID: `${ctx.id}:pr-${currentPr.number}-${Date.now()}`,
        text,
        comment: "",
        source: {
          label: `#${currentPr.number}`,
          icon: "comment",
          subject: `pull request ${currentPr.repo}#${currentPr.number}`,
        },
      })
      box.focus()
      ctx.toast.show({ title: ctx.t("pr.attached", { target }) })
    }
    const prHeader = (currentPr: Details) =>
      `${currentPr.repo}#${currentPr.number}: ${currentPr.title} (${currentPr.branch} → ${currentPr.base}, ${currentPr.url})`
    const attachThread = (currentPr: Details, thread: ReviewThread) =>
      attachQuote(
        currentPr,
        `${prHeader(currentPr)}\n\n---\n\n${threadText(thread)}`,
        `${thread.path.split("/").pop()}${thread.line ? `:${thread.line}` : ""}`,
      )
    const attachConversation = (currentPr: Details, comment: PrConversationComment) => {
      const label = comment.role ? ` (${comment.role})` : ""
      attachQuote(
        currentPr,
        `${prHeader(currentPr)}\n\n@${comment.author}${label} (${comment.url}):\n${comment.body.trim()}`,
        `@${comment.author}`,
      )
    }

    const ask = (currentPr: Details, threads: readonly ReviewThread[], mode: "assess" | "fix" = "assess") => {
      if (threads.length === 0) return
      sendQuote(
        currentPr,
        [
          `${currentPr.repo}#${currentPr.number}: ${currentPr.title} (${currentPr.branch} → ${currentPr.base}, ${currentPr.url})`,
          ...threads.map((thread) =>
            mode === "fix" ? `${threadText(thread)}\n\n${handles(currentPr, thread)}` : threadText(thread),
          ),
        ].join("\n\n---\n\n"),
        mode === "fix"
          ? deps.prompt(threads.length === 1 ? "pr.fixOnePrompt" : "pr.fixAllPrompt", {
              count: threads.length,
              branch: currentPr.branch,
            })
          : deps.prompt(threads.length === 1 ? "pr.askOnePrompt" : "pr.askAllPrompt", { count: threads.length }),
      )
    }

    const askConversation = (currentPr: Details, comment: PrConversationComment, mode: "assess" | "fix") => {
      const header = `${currentPr.repo}#${currentPr.number}: ${currentPr.title} (${currentPr.branch} → ${currentPr.base}, ${currentPr.url})`
      const label = comment.role ? ` (${comment.role})` : ""
      sendQuote(
        currentPr,
        `${header}\n\n@${comment.author}${label} (${comment.url}):\n${comment.body.trim()}`,
        mode === "fix"
          ? deps.prompt("pr.fixConvoPrompt", { branch: currentPr.branch })
          : deps.prompt("pr.askConvoPrompt"),
        mode === "fix" ? "edit" : "comment",
      )
    }

    const fixCi = (currentPr: Details, failing: readonly PrCheck[]) => {
      if (failing.length === 0) return
      const list = failing.map((check) => `- ${check.name}${check.url ? ` (${check.url})` : ""}`).join("\n")
      sendQuote(
        currentPr,
        `${currentPr.repo}#${currentPr.number}: ${currentPr.title} (${currentPr.branch} → ${currentPr.base}, ${currentPr.url})\n\nFailing CI checks:\n${list}`,
        deps.prompt("pr.fixCiPrompt", { count: failing.length, branch: currentPr.branch }),
        "edit",
      )
    }

    const fixConflicts = (currentPr: Details) => {
      sendQuote(
        currentPr,
        `${currentPr.repo}#${currentPr.number}: ${currentPr.title} (${currentPr.branch} → ${currentPr.base}, ${currentPr.url})\n\nMergeable state: CONFLICTING`,
        deps.prompt("pr.fixConflictsPrompt", { branch: currentPr.branch, base: currentPr.base }),
        "edit",
      )
    }

    const copyUrl = async (url: string) => {
      try {
        await ctx.system.copy(url)
        ctx.toast.show({ title: ctx.t("changes.copied") })
      } catch {}
    }

    const copyBranch = async (branchName: string) => {
      try {
        await ctx.system.copy(branchName)
        setCopiedBranch(true)
        setTimeout(() => setCopiedBranch(false), 1500)
      } catch {}
    }

    const copyPathValue = async (key: string, value: string) => {
      try {
        await ctx.system.copy(value)
        setCopiedPath(key)
        setTimeout(() => {
          if (copiedPath() === key) setCopiedPath(undefined)
        }, 1500)
      } catch {}
    }

    const toggleResolve = async (thread: ReviewThread) => {
      const rpc = deps.rpc()
      if (!rpc || busyThreads[thread.id]) return
      setBusyThreads(thread.id, true)
      try {
        const result = (await rpc.githubResolveThread({
          threadId: thread.id,
          resolved: !thread.resolved,
        })) as GitResult
        if (!result.ok) {
          ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: result.output })
          return
        }
        await load()
      } catch (cause) {
        ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: String(cause) })
      } finally {
        setBusyThreads(thread.id, false)
      }
    }

    const submitReply = async (currentPr: Details, thread: ReviewThread, resolveAfter = false) => {
      const rpc = deps.rpc()
      const body = replyBody().trim()
      if (!rpc || !body || !thread.replyTo || busyThreads[thread.id]) return
      setBusyThreads(thread.id, true)
      try {
        const result = (await rpc.githubReplyThread({
          repo: currentPr.repo,
          number: currentPr.number,
          replyTo: thread.replyTo,
          body,
        })) as GitResult
        if (!result.ok) {
          ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: result.output })
          return
        }
        if (resolveAfter && !thread.resolved) {
          const resolved = (await rpc.githubResolveThread({ threadId: thread.id, resolved: true })) as GitResult
          if (!resolved.ok) {
            ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: resolved.output })
          }
        }
        setReplyingId(undefined)
        setReplyBody("")
        await load({ absorbThread: thread.id })
      } catch (cause) {
        ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: String(cause) })
      } finally {
        setBusyThreads(thread.id, false)
      }
    }

    const submitPrComment = async (currentPr: Details) => {
      const rpc = deps.rpc()
      const body = convoBody().trim()
      if (!rpc || !body || postingConvo()) return
      setPostingConvo(true)
      try {
        const result = (await rpc.githubCommentPullRequest({
          repo: currentPr.repo,
          number: currentPr.number,
          body,
        })) as GitResult
        if (!result.ok) {
          ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: result.output })
          return
        }
        setComposingConvo(false)
        setConvoBody("")
        await load({ absorbConvo: true })
      } catch (cause) {
        ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: String(cause) })
      } finally {
        setPostingConvo(false)
      }
    }

    // Shown only when GitHub would accept it: someone else's open, non-draft PR. A server from before these fields
    // existed leaves viewerIsAuthor unset, which keeps the button hidden.
    const canApprove = (currentPr: Details) =>
      currentPr.viewerIsAuthor === false && !currentPr.draft && currentPr.state === "OPEN"
    const approved = (currentPr: Details) => currentPr.viewerReview === "APPROVED"
    const approve = async (currentPr: Details) => {
      const rpc = deps.rpc()
      if (!rpc || approving()) return
      const ok = await ctx.dialogs.confirm({
        title: ctx.t("pr.approveTitle", { number: currentPr.number }),
        description: ctx.t("pr.approveDescription"),
        confirm: ctx.t("pr.approve"),
      })
      if (!ok) return
      setApproving(true)
      try {
        const result = (await rpc.githubApprovePullRequest({
          repo: currentPr.repo,
          number: currentPr.number,
        })) as GitResult
        if (!result.ok) {
          ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: result.output })
          return
        }
        ctx.toast.show({ variant: "success", title: ctx.t("pr.approvedToast", { number: currentPr.number }) })
        await load()
      } catch (cause) {
        ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: String(cause) })
      } finally {
        setApproving(false)
      }
    }

    // Undefined hides Merge (draft, closed, no permission); `reason` shows it disabled with that tooltip.
    const mergeState = (currentPr: Details): { reason?: string } | undefined => {
      const merge = currentPr.merge
      if (!merge?.canMerge || merge.methods.length === 0 || currentPr.draft || currentPr.state !== "OPEN")
        return undefined
      if (merge.queue) return { reason: ctx.t("pr.mergeQueue") }
      if (currentPr.mergeable === "CONFLICTING" || currentPr.mergeState === "DIRTY")
        return { reason: ctx.t("pr.mergeConflicts") }
      if (currentPr.mergeState === "BEHIND") return { reason: ctx.t("pr.mergeBehind") }
      if (currentPr.mergeState === "BLOCKED") return { reason: ctx.t("pr.mergeBlocked") }
      if (currentPr.mergeable !== "MERGEABLE" || !["CLEAN", "UNSTABLE", "HAS_HOOKS"].includes(currentPr.mergeState))
        return { reason: ctx.t("pr.mergeChecking") }
      if (!currentPr.headSha) return { reason: ctx.t("pr.mergeChecking") }
      return {}
    }
    const [merging, setMerging] = createSignal(false)
    const mergeLabel = (method: MergeMethod) =>
      ctx.t(method === "squash" ? "pr.squashMerge" : method === "rebase" ? "pr.rebaseMerge" : "pr.mergeCommit")
    const mergePr = (currentPr: Details) => {
      const merge = currentPr.merge
      if (!merge) return
      const remembered = deps.mergeMethodOf(currentPr.repo)
      const fallback = merge.methods.find((method) => method === merge.defaultMethod) ?? merge.methods[0]
      const [method, setMethod] = createSignal<MergeMethod>(
        remembered && merge.methods.includes(remembered) ? remembered : fallback,
      )
      const [title, setTitle] = createSignal(`${currentPr.title} (#${currentPr.number})`)
      const [message, setMessage] = createSignal("")
      const [deleteBranch, setDeleteBranch] = createSignal(merge.deleteBranch && !currentPr.fork)
      ctx.dialogs.open((handle) => {
        const submit = async () => {
          const rpc = deps.rpc()
          if (!rpc || merging()) return
          setMerging(true)
          try {
            const result = (await rpc.githubMergePullRequest({
              repo: currentPr.repo,
              number: currentPr.number,
              sha: currentPr.headSha,
              method: method(),
              ...(method() !== "rebase" && title().trim() ? { title: title() } : {}),
              ...(method() !== "rebase" && message().trim() ? { message: message() } : {}),
              ...(deleteBranch() && !currentPr.fork ? { deleteBranch: true, branch: currentPr.branch } : {}),
            })) as GitResult
            if (!result.ok) {
              ctx.toast.show({ variant: "error", title: ctx.t("pr.mergeFailed"), description: result.output })
              return
            }
            deps.setMergeMethod(currentPr.repo, method())
            handle.close()
            ctx.toast.show({
              variant: "success",
              title: ctx.t("pr.mergedToast", { number: currentPr.number }),
              ...(result.output ? { description: result.output } : {}),
            })
            await load()
          } catch (cause) {
            ctx.toast.show({ variant: "error", title: ctx.t("pr.mergeFailed"), description: String(cause) })
          } finally {
            setMerging(false)
          }
        }
        return (
          <ui.Dialog
            title={ctx.t("pr.mergeTitle", { number: currentPr.number })}
            footer={
              <>
                <ui.Button variant="ghost" onClick={handle.close}>
                  {ctx.t("pr.cancel")}
                </ui.Button>
                <ui.Button variant="submit" disabled={merging()} onClick={() => void submit()}>
                  {merging() ? ctx.t("pr.merging") : mergeLabel(method())}
                </ui.Button>
              </>
            }
          >
            <div class="wpr-review-editor">
              <p class="wpr-review-note">{ctx.t("pr.mergeDescription", { base: currentPr.base })}</p>
              <Show when={merge.methods.length > 1}>
                <div class="wpr-merge-methods" role="radiogroup" aria-label={ctx.t("pr.mergeMethod")}>
                  <For each={merge.methods}>
                    {(value) => (
                      <label class="wpr-merge-method" data-on={method() === value ? "" : undefined}>
                        <input
                          type="radio"
                          name="wpr-merge-method"
                          checked={method() === value}
                          onChange={() => setMethod(value)}
                        />
                        {mergeLabel(value)}
                      </label>
                    )}
                  </For>
                </div>
              </Show>
              <Show when={method() !== "rebase"}>
                <input
                  class="wpr-merge-title"
                  aria-label={ctx.t("pr.mergeCommitTitle")}
                  value={title()}
                  onInput={(event) => setTitle(event.currentTarget.value)}
                />
                <textarea
                  class="wpr-review-input wpr-merge-message"
                  rows={3}
                  aria-label={ctx.t("pr.mergeCommitMessage")}
                  placeholder={ctx.t("pr.mergeMessagePlaceholder")}
                  value={message()}
                  onInput={(event) => setMessage(event.currentTarget.value)}
                />
              </Show>
              <Show when={!currentPr.fork}>
                <label class="wpr-merge-delete">
                  <input
                    type="checkbox"
                    checked={deleteBranch()}
                    onChange={(event) => setDeleteBranch(event.currentTarget.checked)}
                  />
                  {ctx.t("pr.mergeDeleteBranch", { branch: currentPr.branch })}
                </label>
              </Show>
            </div>
          </ui.Dialog>
        )
      })
    }

    // GitHub needs a summary to request changes, so this asks for one before submitting.
    const requestChangesOn = (currentPr: Details) => {
      const [text, setText] = createSignal("")
      ctx.dialogs.open((handle) => {
        const submit = async () => {
          const rpc = deps.rpc()
          if (!rpc || !text().trim() || requestingChanges()) return
          setRequestingChanges(true)
          try {
            const result = (await rpc.githubRequestChanges({
              repo: currentPr.repo,
              number: currentPr.number,
              body: text(),
            })) as GitResult
            if (!result.ok) {
              ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: result.output })
              return
            }
            handle.close()
            ctx.toast.show({
              variant: "success",
              title: ctx.t("pr.requestedChangesToast", { number: currentPr.number }),
            })
            await load()
          } catch (cause) {
            ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: String(cause) })
          } finally {
            setRequestingChanges(false)
          }
        }
        return (
          <ui.Dialog
            title={ctx.t("pr.requestChangesTitle", { number: currentPr.number })}
            footer={
              <>
                <ui.Button variant="ghost" onClick={handle.close}>
                  {ctx.t("pr.cancel")}
                </ui.Button>
                <ui.Button
                  variant="submit"
                  disabled={!text().trim() || requestingChanges()}
                  onClick={() => void submit()}
                >
                  {ctx.t(requestingChanges() ? "pr.requestingChanges" : "pr.requestChanges")}
                </ui.Button>
              </>
            }
          >
            <div class="wpr-review-editor">
              <p class="wpr-review-note">{ctx.t("pr.requestChangesDescription")}</p>
              <textarea
                class="wpr-review-input"
                rows={5}
                autofocus
                aria-label={ctx.t("pr.requestChanges")}
                placeholder={ctx.t("pr.requestChangesPlaceholder")}
                value={text()}
                onInput={(event) => setText(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                    event.preventDefault()
                    void submit()
                  }
                }}
              />
            </div>
          </ui.Dialog>
        )
      })
    }

    const markReady = async (currentPr: Details) => {
      const rpc = deps.rpc()
      if (!rpc || !currentPr.id || markingReady()) return
      const ok = await ctx.dialogs.confirm({
        title: ctx.t("pr.markReadyTitle", { number: currentPr.number }),
        description: ctx.t("pr.markReadyDescription"),
        confirm: ctx.t("pr.markReady"),
      })
      if (!ok) return
      setMarkingReady(true)
      try {
        const result = (await rpc.githubMarkReady({ prId: currentPr.id })) as GitResult
        if (!result.ok) {
          ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: result.output })
          return
        }
        await load()
      } catch (cause) {
        ctx.toast.show({ variant: "error", title: ctx.t("pr.actionFailed"), description: String(cause) })
      } finally {
        setMarkingReady(false)
      }
    }

    const freshIn = (thread: ReviewThread) => thread.comments.filter((comment) => fresh().has(comment.url)).length

    const errorMessage = (err: LoadError) => {
      if (err.status === "missing") return ctx.t("prs.missing")
      if (err.status === "logged-out") return ctx.t("prs.loggedOut")
      return ctx.t("prs.failed", { message: err.message ?? "" })
    }

    const emptyMessage = () => {
      if (!target()) return ctx.t("pr.none")
      const err = loadError()
      if (err) return errorMessage(err)
      return ctx.t("pr.loading")
    }

    const stateKind = (currentPr: Details) =>
      currentPr.state === "MERGED"
        ? "merged"
        : currentPr.state === "CLOSED"
          ? "closed"
          : currentPr.draft
            ? "draft"
            : "open"

    const stateLabel = (currentPr: Details) =>
      ctx.t(
        currentPr.state === "MERGED"
          ? "pr.merged"
          : currentPr.state === "CLOSED"
            ? "pr.closed"
            : currentPr.draft
              ? "prs.draft"
              : "pr.open",
      )

    const inlineStatus = (
      currentPr: Details,
    ): { tone: "ok" | "danger" | "warn" | "muted"; label: string } | undefined => {
      if (currentPr.state !== "OPEN") return undefined
      if (currentPr.review === "CHANGES_REQUESTED") return { tone: "danger", label: ctx.t("prs.changes") }
      if (currentPr.mergeState === "CLEAN" && currentPr.mergeable !== "CONFLICTING" && !currentPr.draft)
        return { tone: "ok", label: ctx.t("pr.readyToMerge") }
      if (currentPr.review === "APPROVED") return { tone: "ok", label: ctx.t("prs.approved") }
      if (currentPr.mergeState === "BEHIND") return { tone: "warn", label: ctx.t("pr.behindBase") }
      if (currentPr.review === "REVIEW_REQUIRED") return { tone: "muted", label: ctx.t("prs.reviewRequired") }
      return undefined
    }

    const matchesQuery = (thread: ReviewThread, needle: string) => {
      if (!needle) return true
      if (thread.path.toLowerCase().includes(needle)) return true
      return thread.comments.some(
        (comment) => comment.author.toLowerCase().includes(needle) || comment.body.toLowerCase().includes(needle),
      )
    }

    const unresolvedThreads = createMemo(() => (pr()?.threads ?? []).filter((thread) => !thread.resolved))
    const resolvedThreads = createMemo(() => (pr()?.threads ?? []).filter((thread) => thread.resolved))
    const outdatedCount = createMemo(() => unresolvedThreads().filter((thread) => thread.outdated).length)
    const normalizedQuery = () => threadQuery().trim().toLowerCase()
    const visibleThreads = createMemo(() => {
      const needle = normalizedQuery()
      const base = showResolved() ? (pr()?.threads ?? []) : unresolvedThreads()
      return base.filter((thread) => (!hideOutdated() || !thread.outdated) && matchesQuery(thread, needle))
    })
    // Bulk Fix/Ask respects active Hide outdated and search filters so hidden threads are never sent unintentionally.
    const actionableThreads = createMemo(() => {
      const needle = normalizedQuery()
      return unresolvedThreads().filter(
        (thread) => (!hideOutdated() || !thread.outdated) && matchesQuery(thread, needle),
      )
    })
    const hasFilter = () => showResolved() || hideOutdated()

    const freshThreadCount = createMemo(() => unresolvedThreads().reduce((sum, thread) => sum + freshIn(thread), 0))
    const freshConvoCount = createMemo(
      () => (pr()?.conversation ?? []).filter((comment) => fresh().has(comment.url)).length,
    )

    const groupedThreads = createMemo(() => {
      const groups: { path: string; threads: ReviewThread[] }[] = []
      const byPath = new Map<string, { path: string; threads: ReviewThread[] }>()
      for (const thread of visibleThreads()) {
        let entry = byPath.get(thread.path)
        if (!entry) {
          entry = { path: thread.path, threads: [] }
          byPath.set(thread.path, entry)
          groups.push(entry)
        }
        entry.threads.push(thread)
      }
      return groups
    })
    // Keyed by primitive path strings so 30s polls never remount file sections or drop reply textarea focus.
    const groupPaths = createMemo(() => groupedThreads().map((group) => group.path))
    const groupByPath = createMemo(() => new Map(groupedThreads().map((group) => [group.path, group])))
    const resolvedActiveFile = () => {
      const current = activeFile()
      return current && groupByPath().has(current) ? current : groupPaths()[0]
    }

    const jumpToFile = (path: string) => {
      setActiveFile(path)
      setCollapsedFiles(path, false)
      queueMicrotask(() => {
        const section = fileSections.get(path)
        if (!section || !scrollEl) return
        scrollEl.scrollTo({ top: section.offsetTop, behavior: "smooth" })
      })
    }

    const allThreadsCollapsed = () =>
      groupedThreads().length > 0 && groupedThreads().every((group) => !!collapsedFiles[group.path])
    const toggleAllThreads = () => {
      const collapseAll = !allThreadsCollapsed()
      for (const group of groupedThreads()) setCollapsedFiles(group.path, collapseAll)
    }

    const failingChecks = createMemo(() => (pr()?.checkItems ?? []).filter((check) => check.status === "fail"))
    const pendingChecks = createMemo(() => (pr()?.checkItems ?? []).filter((check) => check.status === "pending"))
    const passingChecks = createMemo(() => (pr()?.checkItems ?? []).filter((check) => check.status === "pass"))
    const hasNonPassingChecks = () => failingChecks().length > 0 || pendingChecks().length > 0
    const visibleChecks = createMemo(() => {
      const items = pr()?.checkItems ?? []
      if (!hasNonPassingChecks() || showPassedChecks()) return items
      return items.filter((check) => check.status !== "pass")
    })

    const wrongBranch = () => {
      const current = deps.branchOf(props.directory)
      const value = pr()
      if (!current || !value?.branch) return undefined
      return current === value.branch || current === value.localBranch ? undefined : current
    }

    // The folder is on the PR's branch but not at its latest commit on GitHub, and isn't merely ahead with unpushed
    // work: there are commits to pull. The count comes from the last fetch; before one, it's known only that some exist.
    const unpulled = () => {
      const value = pr()
      const state = deps.gitStateOf(props.directory)
      if (!value?.headSha || !state?.head || wrongBranch() || closedOrMerged()) return undefined
      if (state.head === value.headSha) return undefined
      if ((state.ahead ?? 0) > 0 && !state.behind) return undefined
      return { count: state.behind ?? 0 }
    }

    const blockerSummary = createMemo(() => {
      const currentPr = pr()
      if (!currentPr) return [] as { label: string; severe: boolean }[]
      const items: { label: string; severe: boolean }[] = []
      if (loadError()) items.push({ label: ctx.t("pr.blocker.error"), severe: true })
      if (wrongBranch()) items.push({ label: ctx.t("pr.blocker.branch"), severe: false })
      if (unpulled()) items.push({ label: ctx.t("pr.blocker.unpulled"), severe: false })
      if (currentPr.mergeable === "CONFLICTING" && !closedOrMerged())
        items.push({ label: ctx.t("pr.blocker.conflicts"), severe: true })
      if (failingChecks().length > 0 && !closedOrMerged())
        items.push({ label: ctx.plural("pr.blocker.checks", failingChecks().length), severe: true })
      if (currentPr.draft && !closedOrMerged()) items.push({ label: ctx.t("pr.blocker.draft"), severe: false })
      return items
    })
    const showSearchBar = () =>
      (pr()?.threads.length ?? 0) >= SEARCH_THRESHOLD || searchOpen() || threadQuery().length > 0
    const showFilterMenu = () =>
      resolvedThreads().length > 0 || outdatedCount() > 0 || visibleThreads().length > 1 || hasFilter()
    const showQuietBar = () =>
      !showSearchBar() && (showFilterMenu() || actionableThreads().length > 1 || (pr()?.threads.length ?? 0) > 1)

    createEffect(() => {
      void activeTab()
      void blockersOpen()
      void showPassedChecks()
      void showResolved()
      void hideOutdated()
      void threadQuery()
      void composingConvo()
      void expanded()
      void visibleThreads().length
      void pr()?.conversation.length
      queueMicrotask(() => updateScrollEdges())
    })

    const Hunk = (hunkProps: { path: string; diffHunk: string }) => {
      const parsed = createMemo(() => parseHunkTail(hunkProps.diffHunk))
      const html = createMemo(() =>
        highlightLines(
          parsed().map((line) => line.text),
          languageOf(hunkProps.path),
        ),
      )
      return (
        <Show when={parsed().length > 0}>
          <div class="wpr-hunk">
            <For each={parsed()}>
              {(line, index) => (
                <div class="wpr-hunk-line" data-kind={line.kind}>
                  <span class="wpr-hunk-num">{line.num ?? ""}</span>
                  <span class="wpr-hunk-sign" aria-hidden="true">
                    {line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}
                  </span>
                  <span class="wpr-hunk-code" innerHTML={html()[index()] || " "} />
                </div>
              )}
            </For>
          </div>
        </Show>
      )
    }

    const CommentBody = (bodyProps: { id: string; body: string; isBot: boolean }) => {
      const clampable = () => bodyProps.isBot && isLongBotComment(bodyProps.body)
      const clamped = () => clampable() && !expandedBots[bodyProps.id]
      return (
        <>
          <div class="wpr-md-wrap" data-clamped={clamped() ? "" : undefined}>
            <ui.Markdown text={bodyProps.body} class="wpr-markdown" />
          </div>
          <Show when={clampable()}>
            <button
              type="button"
              class="wpr-more-link"
              onClick={() => setExpandedBots(bodyProps.id, !expandedBots[bodyProps.id])}
            >
              {ctx.t(expandedBots[bodyProps.id] ? "pr.showLess" : "pr.showMore")}
            </button>
          </Show>
        </>
      )
    }

    return (
      <div class="wpr" ref={observeRoot} data-expanded={expanded() ? "" : undefined}>
        <Show
          when={pr()}
          fallback={
            <div class="wpr-empty">
              <span>{emptyMessage()}</span>
              <Show when={loadError()}>
                <ui.Button size="small" variant="ghost" icon="refresh" disabled={loading()} onClick={() => void load()}>
                  {ctx.t("pr.retry")}
                </ui.Button>
              </Show>
            </div>
          }
        >
          {(currentPr) => (
            <>
              <div class="wpr-bar">
                <span class="wpr-bar-id" title={`${currentPr().repo} #${currentPr().number}`}>
                  <span class="wpr-bar-repo">{currentPr().repo}</span>
                  <span class="wpr-bar-num">#{currentPr().number}</span>
                </span>
                <span class="wpr-spacer" />
                <div class="wpr-bar-actions">
                  <div class="wpr-more">
                    <ui.Tooltip value={ctx.t("pr.more")}>
                      <ui.IconButton
                        icon="outline-dots"
                        size="small"
                        variant="ghost-muted"
                        pressed={moreOpen()}
                        label={ctx.t("pr.more")}
                        onClick={() => {
                          setMoreOpen((open) => !open)
                          setFilterOpen(false)
                        }}
                      />
                    </ui.Tooltip>
                    <Show when={moreOpen()}>
                      <div class="wpr-menu" role="menu" aria-label={ctx.t("pr.more")}>
                        <button
                          type="button"
                          role="menuitem"
                          class="wpr-menu-row"
                          onClick={() => {
                            setMoreOpen(false)
                            ctx.system.openExternal(currentPr().url)
                          }}
                        >
                          <ui.Icon name="arrow-up-right" size="small" class="wpr-menu-icon" />
                          <span class="wpr-menu-label">{ctx.t("pr.openOnGitHub")}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          class="wpr-menu-row"
                          onClick={() => {
                            setMoreOpen(false)
                            void copyUrl(currentPr().url)
                          }}
                        >
                          <ui.Icon name="copy" size="small" class="wpr-menu-icon" />
                          <span class="wpr-menu-label">{ctx.t("pr.copyUrl")}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          class="wpr-menu-row"
                          onClick={() => {
                            setMoreOpen(false)
                            void copyBranch(currentPr().branch)
                          }}
                        >
                          <ui.Icon name="branch" size="small" class="wpr-menu-icon" />
                          <span class="wpr-menu-label">{ctx.t("pr.copyBranch")}</span>
                        </button>
                        <Show when={currentPr().draft && !closedOrMerged()}>
                          <button
                            type="button"
                            role="menuitem"
                            class="wpr-menu-row"
                            disabled={markingReady()}
                            onClick={() => {
                              setMoreOpen(false)
                              void markReady(currentPr())
                            }}
                          >
                            <ui.Icon name="check" size="small" class="wpr-menu-icon" />
                            <span class="wpr-menu-label">{ctx.t("pr.markReady")}</span>
                          </button>
                        </Show>
                        <Show when={visibleThreads().length > 0}>
                          <div class="wpr-menu-sep" role="separator" />
                          <button
                            type="button"
                            role="menuitem"
                            class="wpr-menu-row"
                            onClick={() => {
                              setMoreOpen(false)
                              setActiveTab("threads")
                              toggleAllThreads()
                            }}
                          >
                            <ui.Icon
                              name={allThreadsCollapsed() ? "expand" : "collapse"}
                              size="small"
                              class="wpr-menu-icon"
                            />
                            <span class="wpr-menu-label">
                              {ctx.t(allThreadsCollapsed() ? "pr.expandAllThreads" : "pr.collapseAllThreads")}
                            </span>
                          </button>
                        </Show>
                      </div>
                    </Show>
                  </div>
                  <ui.Tooltip value={ctx.t("pr.viewChanges")}>
                    <ui.IconButton
                      icon={deps.icons.changes}
                      size="small"
                      variant="ghost-muted"
                      label={ctx.t("pr.viewChanges")}
                      onClick={() => deps.openChanges(props.sessionID)}
                    />
                  </ui.Tooltip>
                  <ui.Tooltip value={ctx.t("prs.refresh")}>
                    <ui.IconButton
                      icon="refresh"
                      size="small"
                      variant="ghost-muted"
                      busy={loading()}
                      label={ctx.t("prs.refresh")}
                      onClick={() => void load()}
                    />
                  </ui.Tooltip>
                  <ui.Tooltip value={ctx.t(expanded() ? "changes.collapse" : "changes.expand")}>
                    <ui.IconButton
                      icon={expanded() ? deps.icons.collapse : deps.icons.expand}
                      size="small"
                      variant="ghost-muted"
                      pressed={expanded()}
                      label={ctx.t(expanded() ? "changes.collapse" : "changes.expand")}
                      onClick={toggleExpanded}
                    />
                  </ui.Tooltip>
                </div>
              </div>

              <header class="wpr-head">
                <div class="wpr-title-row">
                  <span
                    class="wpr-state-icon"
                    data-kind={stateKind(currentPr())}
                    title={stateLabel(currentPr())}
                    aria-label={stateLabel(currentPr())}
                  >
                    <ui.Icon name={currentPr().state === "MERGED" ? deps.icons.prMerged : deps.icons.pr} size="small" />
                  </span>
                  <h2 class="wpr-title">
                    <a
                      href={currentPr().url}
                      title={ctx.t("pr.openOnGitHub")}
                      onClick={(event) => {
                        event.preventDefault()
                        ctx.system.openExternal(currentPr().url)
                      }}
                    >
                      {currentPr().title}
                    </a>
                  </h2>
                </div>

                <div class="wpr-meta-stack">
                  <div class="wpr-meta-row">
                    <ui.Tooltip value={ctx.t(copiedBranch() ? "pr.copiedBranch" : "pr.copyBranch")}>
                      <button
                        type="button"
                        class="wpr-branch-inline"
                        data-copied={copiedBranch() ? "" : undefined}
                        onClick={() => void copyBranch(currentPr().branch)}
                      >
                        {currentPr().branch} → {currentPr().base}
                      </button>
                    </ui.Tooltip>
                    <ui.Tooltip value={ctx.t("pr.openDiff")}>
                      <button
                        type="button"
                        class="wpr-meta-stats"
                        aria-label={ctx.t("pr.openDiff")}
                        onClick={() => deps.openChanges(props.sessionID, undefined, { commits: !wrongBranch() })}
                      >
                        <span class="wpr-added">+{currentPr().additions}</span>{" "}
                        <span class="wpr-deleted">−{currentPr().deletions}</span>
                      </button>
                    </ui.Tooltip>
                  </div>
                  <div class="wpr-meta-row wpr-meta-who-row">
                    <span class="wpr-meta-who">
                      <span class="wpr-meta-author">@{currentPr().author}</span>
                      <span class="wpr-meta-sep" aria-hidden="true">
                        ·
                      </span>
                      <span>{relative(currentPr().updated, now())}</span>
                      <Show when={inlineStatus(currentPr())}>
                        {(status) => (
                          <>
                            <span class="wpr-meta-sep" aria-hidden="true">
                              ·
                            </span>
                            <span class="wpr-inline-status" data-tone={status().tone}>
                              {status().label}
                            </span>
                          </>
                        )}
                      </Show>
                      {/* Once approved, the viewer's ✓ in the reviewer list says so and the button goes away. */}
                      <Show when={canApprove(currentPr()) && !approved(currentPr())}>
                        <button
                          type="button"
                          class="wpr-approve"
                          disabled={approving()}
                          onClick={() => void approve(currentPr())}
                        >
                          <span aria-hidden="true">✓</span>
                          {ctx.t(approving() ? "pr.approving" : "pr.approve")}
                        </button>
                      </Show>
                      <Show when={canApprove(currentPr())}>
                        <button
                          type="button"
                          class="wpr-request-changes"
                          disabled={requestingChanges()}
                          onClick={() => requestChangesOn(currentPr())}
                        >
                          {ctx.t(requestingChanges() ? "pr.requestingChanges" : "pr.requestChanges")}
                        </button>
                      </Show>
                      <Show when={mergeState(currentPr())}>
                        {(state) => (
                          <ui.Tooltip value={state().reason ?? ctx.t("pr.mergeHint", { base: currentPr().base })}>
                            {/* A disabled button gets no pointer events, so the wrapper keeps the tooltip. */}
                            <span class="wpr-merge-wrap">
                              <button
                                type="button"
                                class="wpr-merge"
                                disabled={!!state().reason || merging()}
                                onClick={() => mergePr(currentPr())}
                              >
                                {ctx.t(merging() ? "pr.merging" : "pr.merge")}
                              </button>
                            </span>
                          </ui.Tooltip>
                        )}
                      </Show>
                    </span>
                    <Show when={currentPr().reviewers.length > 0}>
                      <span class="wpr-revs-inline">
                        <For each={currentPr().reviewers}>
                          {(reviewer) => (
                            <span class="wpr-rev-inline" title={ctx.t(`pr.reviewer.${reviewer.state}`)}>
                              <span class="wpr-rev-glyph" data-state={reviewer.state} aria-hidden="true">
                                {reviewer.state === "approved" ? "✓" : reviewer.state === "changes" ? "×" : "·"}
                              </span>
                              <span>{reviewer.login}</span>
                            </span>
                          )}
                        </For>
                      </span>
                    </Show>
                  </div>
                </div>
              </header>

              <Show when={blockerSummary().length > 0}>
                <div class="wpr-blockers">
                  <Show when={blockerSummary().length > 1}>
                    <button
                      type="button"
                      class="wpr-blocker-summary"
                      aria-expanded={blockersOpen()}
                      onClick={() => setBlockersOpen((open) => !open)}
                    >
                      <span
                        class="wpr-dot"
                        data-state={blockerSummary().some((item) => item.severe) ? "changes" : "pending"}
                      />
                      <span class="wpr-blocker-summary-text">
                        <strong>{ctx.t("pr.blockersSummary", { count: blockerSummary().length })}</strong>
                        <span class="wpr-meta-sep" aria-hidden="true">
                          {" "}
                          ·{" "}
                        </span>
                        <span>
                          {blockerSummary()
                            .map((item) => item.label)
                            .join(", ")}
                        </span>
                      </span>
                      <ui.Icon name={blockersOpen() ? "chevron-down" : "chevron-right"} size="small" />
                    </button>
                  </Show>
                  <Show when={blockerSummary().length === 1 || blockersOpen()}>
                    <Show when={loadError()}>
                      {(err) => (
                        <div class="wpr-blocker-row">
                          <span class="wpr-dot" data-state="changes" />
                          <span class="wpr-blocker-text">{errorMessage(err())}</span>
                          <ui.Button
                            size="small"
                            variant="ghost"
                            icon="refresh"
                            disabled={loading()}
                            onClick={() => void load()}
                          >
                            {ctx.t("pr.retry")}
                          </ui.Button>
                        </div>
                      )}
                    </Show>
                    <Show when={wrongBranch()}>
                      {(current) => (
                        <div class="wpr-blocker-row">
                          <span class="wpr-dot" data-state="pending" />
                          <span class="wpr-blocker-text">
                            {ctx.t("pr.otherBranchShort", { current: current(), branch: currentPr().branch })}
                          </span>
                          <ui.Button
                            size="small"
                            variant="ghost"
                            onClick={() =>
                              deps.checkoutBranch(props.directory, currentPr().localBranch || currentPr().branch)
                            }
                          >
                            {ctx.t("pr.checkout")}
                          </ui.Button>
                        </div>
                      )}
                    </Show>
                    <Show when={unpulled()}>
                      {(state) => (
                        <div class="wpr-blocker-row">
                          <span class="wpr-dot" data-state="pending" />
                          <span class="wpr-blocker-text">
                            {state().count > 0 ? ctx.plural("pr.unpulled", state().count) : ctx.t("pr.unpulledUnknown")}
                          </span>
                          <ui.Button size="small" variant="ghost" onClick={() => deps.pull(props.directory)}>
                            {ctx.t("git.pull")}
                          </ui.Button>
                        </div>
                      )}
                    </Show>
                    <Show when={currentPr().mergeable === "CONFLICTING" && !closedOrMerged()}>
                      <div class="wpr-blocker-row">
                        <span class="wpr-dot" data-state="changes" />
                        <span class="wpr-blocker-text">{ctx.t("pr.conflictNotice", { base: currentPr().base })}</span>
                        <ui.Button
                          size="small"
                          variant="ghost"
                          icon="edit"
                          disabled={!canAsk()}
                          onClick={() => fixConflicts(currentPr())}
                        >
                          {ctx.t("pr.fixConflicts")}
                        </ui.Button>
                      </div>
                    </Show>
                    <Show when={failingChecks().length > 0 && !closedOrMerged()}>
                      <div class="wpr-blocker-row">
                        <span class="wpr-dot" data-state="changes" />
                        <button type="button" class="wpr-blocker-link" onClick={() => switchTab("checks")}>
                          {ctx.plural("pr.checksFailing", failingChecks().length, {
                            passed: passingChecks().length,
                            total: currentPr().checkItems.length,
                          })}
                        </button>
                        <ui.Tooltip value={ctx.t("pr.fixCiHint")}>
                          <ui.Button
                            size="small"
                            variant="ghost"
                            icon="edit"
                            disabled={!canAsk()}
                            onClick={() => fixCi(currentPr(), failingChecks())}
                          >
                            {ctx.t("pr.fixCi")}
                          </ui.Button>
                        </ui.Tooltip>
                      </div>
                    </Show>
                    <Show when={currentPr().draft && !closedOrMerged()}>
                      <div class="wpr-blocker-row">
                        <span class="wpr-dot" data-state="draft" />
                        <span class="wpr-blocker-text">{ctx.t("pr.draftNotice")}</span>
                        <ui.Button
                          size="small"
                          variant="ghost"
                          disabled={markingReady()}
                          onClick={() => void markReady(currentPr())}
                        >
                          {ctx.t("pr.markReady")}
                        </ui.Button>
                      </div>
                    </Show>
                  </Show>
                </div>
              </Show>

              <nav class="wpr-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab() === "threads"}
                  class="wpr-tab"
                  data-active={activeTab() === "threads" ? "" : undefined}
                  onClick={() => switchTab("threads")}
                >
                  <Show when={freshThreadCount() > 0}>
                    <span class="wpr-dot" data-state="new" />
                  </Show>
                  <span>{ctx.t("pr.tab.threads")}</span>
                  <span class="wpr-tab-count">{unresolvedThreads().length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab() === "checks"}
                  class="wpr-tab"
                  data-active={activeTab() === "checks" ? "" : undefined}
                  onClick={() => switchTab("checks")}
                >
                  <Show when={failingChecks().length > 0 || pendingChecks().length > 0}>
                    <span class="wpr-dot" data-state={failingChecks().length > 0 ? "changes" : "pending"} />
                  </Show>
                  <span>{ctx.t("pr.tab.checks")}</span>
                  <Show when={currentPr().checkItems.length > 0}>
                    <span class="wpr-tab-count">
                      {passingChecks().length}/{currentPr().checkItems.length}
                    </span>
                  </Show>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab() === "conversation"}
                  class="wpr-tab"
                  data-active={activeTab() === "conversation" ? "" : undefined}
                  onClick={() => switchTab("conversation")}
                >
                  <Show when={freshConvoCount() > 0}>
                    <span class="wpr-dot" data-state="new" />
                  </Show>
                  <span>{ctx.t("pr.tab.conversation")}</span>
                  <span class="wpr-tab-count">{currentPr().conversation.length}</span>
                </button>
                <Show when={currentPr().description?.trim()}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab() === "description"}
                    class="wpr-tab"
                    data-active={activeTab() === "description" ? "" : undefined}
                    onClick={() => switchTab("description")}
                  >
                    <span>{ctx.t("pr.description")}</span>
                  </button>
                </Show>
                <Show when={fresh().size > 0}>
                  <ui.Button size="small" variant="ghost" class="wpr-mark-seen" onClick={markSeen}>
                    {ctx.t("pr.markSeen")}
                  </ui.Button>
                </Show>
              </nav>

              <Show when={activeTab() === "threads" && (showSearchBar() || showQuietBar())}>
                <div class={showSearchBar() ? "wpr-filter-bar" : "wpr-quiet-bar"}>
                  <Show
                    when={showSearchBar()}
                    fallback={
                      <>
                        <span class="wpr-spacer" />
                        <Show when={(pr()?.threads.length ?? 0) > 1}>
                          <ui.Tooltip value={ctx.t("pr.filterThreads")}>
                            <ui.IconButton
                              icon="magnifying-glass"
                              size="small"
                              variant="ghost-muted"
                              label={ctx.t("pr.filterThreads")}
                              onClick={() => setSearchOpen(true)}
                            />
                          </ui.Tooltip>
                        </Show>
                      </>
                    }
                  >
                    <div class="wpr-search-wrap">
                      <ui.Icon name="magnifying-glass" size="small" class="wpr-search-icon" />
                      <input
                        ref={(el) => {
                          if (searchOpen()) queueMicrotask(() => el.focus())
                        }}
                        type="search"
                        class="wpr-search"
                        aria-label={ctx.t("pr.filterThreads")}
                        placeholder={ctx.t("pr.filterThreads")}
                        value={threadQuery()}
                        onInput={(event) => setThreadQuery(event.currentTarget.value)}
                        onBlur={() => {
                          if (!threadQuery() && (pr()?.threads.length ?? 0) < SEARCH_THRESHOLD) setSearchOpen(false)
                        }}
                      />
                    </div>
                  </Show>
                  <Show when={showFilterMenu()}>
                    <div class="wpr-filter">
                      <span class="wpr-filter-trigger" data-active={hasFilter() ? "" : undefined}>
                        <ui.Tooltip value={ctx.t("pr.filterThreads")}>
                          <ui.IconButton
                            icon={deps.icons.filter}
                            size="small"
                            variant="ghost-muted"
                            pressed={filterOpen()}
                            label={ctx.t("pr.filterThreads")}
                            onClick={() => {
                              setFilterOpen((open) => !open)
                              setMoreOpen(false)
                            }}
                          />
                        </ui.Tooltip>
                      </span>
                      <Show when={filterOpen()}>
                        <div class="wpr-menu" role="menu" aria-label={ctx.t("pr.filterThreads")}>
                          <button
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={showResolved()}
                            class="wpr-menu-row"
                            disabled={resolvedThreads().length === 0 && !showResolved()}
                            onClick={() => setShowResolved((on) => !on)}
                          >
                            <span class="wpr-menu-label">
                              {ctx.t("pr.showResolved", { count: resolvedThreads().length })}
                            </span>
                            <span class="wpr-check" data-checked={showResolved() ? "" : undefined} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={hideOutdated()}
                            class="wpr-menu-row"
                            disabled={outdatedCount() === 0 && !hideOutdated()}
                            onClick={() => setHideOutdated((on) => !on)}
                          >
                            <span class="wpr-menu-label">{ctx.t("pr.hideOutdated", { count: outdatedCount() })}</span>
                            <span class="wpr-check" data-checked={hideOutdated() ? "" : undefined} aria-hidden="true" />
                          </button>
                          <Show when={visibleThreads().length > 1}>
                            <div class="wpr-menu-sep" role="separator" />
                            <button
                              type="button"
                              role="menuitem"
                              class="wpr-menu-row"
                              onClick={() => {
                                toggleAllThreads()
                                setFilterOpen(false)
                              }}
                            >
                              <span class="wpr-menu-label">
                                {ctx.t(allThreadsCollapsed() ? "pr.expandAllThreads" : "pr.collapseAllThreads")}
                              </span>
                            </button>
                          </Show>
                        </div>
                      </Show>
                    </div>
                  </Show>
                  <Show when={actionableThreads().length > 1}>
                    <Show when={!closedOrMerged()}>
                      <ui.Tooltip value={ctx.t("pr.fixAllHint")}>
                        <ui.Button
                          size="small"
                          variant="ghost"
                          icon="edit"
                          disabled={!canAsk()}
                          onClick={() => ask(currentPr(), actionableThreads(), "fix")}
                        >
                          {actionableThreads().length === unresolvedThreads().length
                            ? ctx.t("pr.fixAll")
                            : ctx.t("pr.fixCount", { count: actionableThreads().length })}
                        </ui.Button>
                      </ui.Tooltip>
                    </Show>
                    <ui.Tooltip value={ctx.t("pr.askAllHint")}>
                      <ui.Button
                        size="small"
                        variant="ghost"
                        icon="comment"
                        disabled={!canAsk()}
                        onClick={() => ask(currentPr(), actionableThreads())}
                      >
                        {actionableThreads().length === unresolvedThreads().length
                          ? ctx.t("pr.askAll")
                          : ctx.t("pr.askCount", { count: actionableThreads().length })}
                      </ui.Button>
                    </ui.Tooltip>
                  </Show>
                </div>
              </Show>

              <div class="wpr-body">
                <div
                  class="wpr-scroll"
                  classList={{ "wpr-scrolling": scrolling() }}
                  data-fade-top={fadeTop() ? "" : undefined}
                  data-fade-bottom={fadeBottom() ? "" : undefined}
                  ref={observeScroll}
                  onScroll={onScroll}
                >
                  <Show when={activeTab() === "threads"}>
                    <Show
                      when={groupedThreads().length > 0}
                      fallback={
                        <p class="wpr-muted wpr-empty-tab">
                          {ctx.t(
                            unresolvedThreads().length === 0 && !showResolved() && !normalizedQuery()
                              ? "pr.allResolved"
                              : "pr.noMatchingThreads",
                          )}
                        </p>
                      }
                    >
                      <For each={groupPaths()}>
                        {(path) => {
                          const group = () => groupByPath().get(path)
                          const threads = () => group()?.threads ?? []
                          const badge = badgeOf(path)
                          const parts = splitPath(path)
                          const collapsed = () => !!collapsedFiles[path]
                          const single = () => (threads().length === 1 ? threads()[0] : undefined)
                          const singleBusy = () => {
                            const one = single()
                            return one ? !!busyThreads[one.id] : false
                          }
                          const isNewGroup = () =>
                            threads().some((thread) => !thread.resolved && freshIn(thread) === thread.comments.length)
                          const allResolved = () => threads().length > 0 && threads().every((thread) => thread.resolved)
                          const totalComments = () => threads().reduce((sum, thread) => sum + thread.comments.length, 0)
                          const firstAuthor = () => threads()[0]?.comments[0]?.author
                          const copyTarget = () => {
                            const one = single()
                            return one && one.line ? `${path}:${one.line}` : path
                          }

                          const renderThreadContent = (thread: ReviewThread, showSubbar: boolean) => {
                            const busy = () => !!busyThreads[thread.id]
                            const isNewThread = () => !thread.resolved && freshIn(thread) === thread.comments.length
                            return (
                              <div
                                class="wpr-subthread"
                                classList={{ "wpr-subthread-resolved": thread.resolved && threads().length > 1 }}
                              >
                                <Show when={showSubbar}>
                                  <div class="wpr-subthread-bar">
                                    <Show when={thread.line}>
                                      <span class="wpr-subthread-line">{ctx.t("pr.line", { line: thread.line })}</span>
                                    </Show>
                                    <Show when={isNewThread()}>
                                      <span class="wpr-tag" data-kind="new">
                                        {ctx.t("pr.newThread")}
                                      </span>
                                    </Show>
                                    <Show when={thread.outdated}>
                                      <span class="wpr-tag" data-kind="outdated">
                                        {ctx.t("pr.outdated")}
                                      </span>
                                    </Show>
                                    <Show when={thread.resolved}>
                                      <span class="wpr-tag" data-kind="open">
                                        {ctx.t("pr.resolved")}
                                      </span>
                                    </Show>
                                    <span class="wpr-spacer" />
                                    <span class="wpr-subthread-resolve">
                                      <ui.Tooltip value={ctx.t(thread.resolved ? "pr.unresolve" : "pr.resolve")}>
                                        <ui.IconButton
                                          icon={thread.resolved ? "arrow-undo-down" : "check"}
                                          size="small"
                                          variant="ghost-muted"
                                          busy={busy()}
                                          label={ctx.t(thread.resolved ? "pr.unresolve" : "pr.resolve")}
                                          onClick={() => void toggleResolve(thread)}
                                        />
                                      </ui.Tooltip>
                                    </span>
                                  </div>
                                </Show>
                                <Hunk path={thread.path} diffHunk={thread.diffHunk} />
                                <For each={thread.comments}>
                                  {(comment, index) => (
                                    <div
                                      class="wpr-comment"
                                      classList={{ "wpr-comment-new": !thread.resolved && fresh().has(comment.url) }}
                                    >
                                      <div class="wpr-comment-head">
                                        <span class="wpr-author">{comment.author}</span>
                                        <Show when={comment.author === currentPr().author}>
                                          <span class="wpr-role-tag">{ctx.t("pr.author")}</span>
                                        </Show>
                                        <Show when={comment.isBot}>
                                          <span class="wpr-role-tag" data-kind="bot">
                                            {ctx.t("pr.bot")}
                                          </span>
                                        </Show>
                                        <a
                                          href={comment.url}
                                          class="wpr-link-muted"
                                          title={ctx.t("pr.openCommentOnGitHub")}
                                          onClick={(event) => {
                                            event.preventDefault()
                                            ctx.system.openExternal(comment.url)
                                          }}
                                        >
                                          {relative(comment.created, now())} ↗
                                        </a>
                                        <Show when={!thread.resolved && fresh().has(comment.url)}>
                                          <span class="wpr-tag" data-kind="new">
                                            {ctx.t("pr.new")}
                                          </span>
                                        </Show>
                                      </div>
                                      <CommentBody
                                        id={`t:${thread.id}:${index()}`}
                                        body={comment.body}
                                        isBot={comment.isBot}
                                      />
                                    </div>
                                  )}
                                </For>

                                <Show when={replyingId() === thread.id}>
                                  <div class="wpr-reply-box">
                                    <textarea
                                      ref={(el) => queueMicrotask(() => el.focus())}
                                      class="wpr-reply-input"
                                      placeholder={ctx.t("pr.replyPlaceholder")}
                                      value={replyBody()}
                                      disabled={busy()}
                                      onInput={(event) => setReplyBody(event.currentTarget.value)}
                                      onKeyDown={(event) => {
                                        if (event.key === "Escape") {
                                          event.preventDefault()
                                          setReplyingId(undefined)
                                        } else if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                                          event.preventDefault()
                                          void submitReply(currentPr(), thread, false)
                                        }
                                      }}
                                    />
                                    <div class="wpr-reply-foot">
                                      <span class="wpr-kbd-hint">
                                        {ctx.t("pr.shortcutPost", { key: submitShortcut })}
                                      </span>
                                      <span class="wpr-spacer" />
                                      <button
                                        type="button"
                                        class="wpr-reply-ghost"
                                        disabled={busy()}
                                        onClick={() => setReplyingId(undefined)}
                                      >
                                        {ctx.t("pr.cancel")}
                                      </button>
                                      <Show when={!thread.resolved}>
                                        <button
                                          type="button"
                                          class="wpr-reply-btn"
                                          disabled={busy() || !replyBody().trim()}
                                          onClick={() => void submitReply(currentPr(), thread, true)}
                                        >
                                          {ctx.t("pr.replyAndResolve")}
                                        </button>
                                      </Show>
                                      <button
                                        type="button"
                                        class="wpr-reply-btn wpr-reply-primary"
                                        disabled={busy() || !replyBody().trim()}
                                        onClick={() => void submitReply(currentPr(), thread, false)}
                                      >
                                        {ctx.t("pr.postReply")}
                                      </button>
                                    </div>
                                  </div>
                                </Show>

                                <div class="wpr-thread-foot">
                                  <Show when={thread.replyTo > 0 && !thread.resolved}>
                                    <ui.Button
                                      size="small"
                                      variant="ghost"
                                      icon="bubble-5"
                                      disabled={busy()}
                                      onClick={() => {
                                        if (replyingId() === thread.id) {
                                          setReplyingId(undefined)
                                        } else {
                                          setReplyingId(thread.id)
                                          setReplyBody("")
                                        }
                                      }}
                                    >
                                      {ctx.t("pr.replyShort")}
                                    </ui.Button>
                                    {/* Your own reply first, then the agent actions, all in one group under the thread. */}
                                    <span class="wpr-foot-sep" aria-hidden="true" />
                                  </Show>
                                  <Show when={!closedOrMerged() && !thread.resolved}>
                                    <ui.Tooltip value={ctx.t("pr.fixOneHint")}>
                                      <ui.Button
                                        size="small"
                                        variant="ghost"
                                        icon="edit"
                                        disabled={!canAsk()}
                                        onClick={() => ask(currentPr(), [thread], "fix")}
                                      >
                                        {ctx.t("pr.fixOne")}
                                      </ui.Button>
                                    </ui.Tooltip>
                                  </Show>
                                  <ui.Tooltip value={ctx.t("pr.askOneHint")}>
                                    <ui.Button
                                      size="small"
                                      variant="ghost"
                                      icon="comment"
                                      disabled={!canAsk()}
                                      onClick={() => ask(currentPr(), [thread])}
                                    >
                                      {ctx.t("pr.askOne")}
                                    </ui.Button>
                                  </ui.Tooltip>
                                  <ui.Tooltip value={ctx.t("pr.attachHint")}>
                                    <ui.Button
                                      size="small"
                                      variant="ghost"
                                      icon="outline-quote"
                                      disabled={!canAttach()}
                                      onClick={() => attachThread(currentPr(), thread)}
                                    >
                                      {ctx.t("pr.attach")}
                                    </ui.Button>
                                  </ui.Tooltip>
                                </div>
                              </div>
                            )
                          }

                          return (
                            <section
                              class="wpr-thread"
                              classList={{
                                "wpr-thread-new": isNewGroup(),
                                "wpr-thread-resolved": allResolved(),
                                "wpr-thread-collapsed": collapsed(),
                              }}
                              ref={(el) => {
                                fileSections.set(path, el)
                                onCleanup(() => {
                                  if (fileSections.get(path) === el) fileSections.delete(path)
                                })
                              }}
                            >
                              <div
                                class="wpr-thread-head"
                                onClick={() => {
                                  setActiveFile(path)
                                  setCollapsedFiles(path, !collapsed())
                                }}
                              >
                                <button
                                  type="button"
                                  class="wpr-thread-collapse"
                                  aria-label={ctx.t(collapsed() ? "changes.expand" : "changes.collapse")}
                                  aria-expanded={!collapsed()}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    setCollapsedFiles(path, !collapsed())
                                  }}
                                >
                                  <ui.Icon name={collapsed() ? "chevron-right" : "chevron-down"} size="small" />
                                </button>
                                <span class="wpr-file-badge" style={{ color: badge.color }}>
                                  {badge.label}
                                </span>
                                <button
                                  type="button"
                                  class="wpr-path-link wpr-mono wpr-path-rtl"
                                  title={ctx.t("pr.openInChanges", { path })}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    deps.openChanges(props.sessionID, path)
                                  }}
                                >
                                  <bdi>
                                    <span class="wpr-path-dir">{parts.dir}</span>
                                    <span class="wpr-path-file">{parts.name}</span>
                                    <Show when={single()?.line}>
                                      <span class="wpr-path-line">:{single()!.line}</span>
                                    </Show>
                                  </bdi>
                                </button>
                                <span
                                  class="wpr-copy-btn wpr-thread-copy"
                                  data-copied={copiedPath() === path ? "" : undefined}
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  <ui.Tooltip
                                    value={ctx.t(copiedPath() === path ? "changes.copied" : "changes.copyPath")}
                                  >
                                    <ui.IconButton
                                      icon={copiedPath() === path ? "check" : "copy"}
                                      size="small"
                                      variant="ghost-muted"
                                      label={ctx.t("changes.copyPath")}
                                      onClick={() => void copyPathValue(path, copyTarget())}
                                    />
                                  </ui.Tooltip>
                                </span>
                                <Show
                                  when={
                                    single() && !single()!.resolved && freshIn(single()!) === single()!.comments.length
                                  }
                                >
                                  <span class="wpr-tag" data-kind="new">
                                    {ctx.t("pr.newThread")}
                                  </span>
                                </Show>
                                <Show when={single()?.outdated}>
                                  <span class="wpr-tag" data-kind="outdated">
                                    {ctx.t("pr.outdated")}
                                  </span>
                                </Show>
                                <Show when={single()?.resolved}>
                                  <span class="wpr-tag" data-kind="open">
                                    {ctx.t("pr.resolved")}
                                  </span>
                                </Show>
                                <Show when={collapsed() && firstAuthor()}>
                                  <span class="wpr-collapsed-meta">
                                    @{firstAuthor()} · {ctx.plural("pr.commentsCount", totalComments())}
                                  </span>
                                </Show>
                                <span class="wpr-spacer" />
                                <Show when={threads().length > 1}>
                                  <span class="wpr-group-count">{ctx.plural("pr.threadsCount", threads().length)}</span>
                                </Show>
                                <Show when={single()}>
                                  {(one) => (
                                    <div class="wpr-thread-actions" onClick={(event) => event.stopPropagation()}>
                                      <ui.Tooltip value={ctx.t(one().resolved ? "pr.unresolve" : "pr.resolve")}>
                                        <ui.IconButton
                                          icon={one().resolved ? "arrow-undo-down" : "check"}
                                          size="small"
                                          variant="ghost-muted"
                                          busy={singleBusy()}
                                          label={ctx.t(one().resolved ? "pr.unresolve" : "pr.resolve")}
                                          onClick={() => void toggleResolve(one())}
                                        />
                                      </ui.Tooltip>
                                    </div>
                                  )}
                                </Show>
                              </div>

                              <Show when={!collapsed()}>
                                <For each={threads()}>
                                  {(thread) => renderThreadContent(thread, threads().length > 1)}
                                </For>
                              </Show>
                            </section>
                          )
                        }}
                      </For>
                    </Show>
                  </Show>

                  <Show when={activeTab() === "checks"}>
                    <Show
                      when={currentPr().checkItems.length > 0}
                      fallback={<p class="wpr-muted wpr-empty-tab">{ctx.t("pr.noChecks")}</p>}
                    >
                      <div class="wpr-tab-head">
                        <span class="wpr-muted">
                          {ctx.t("pr.checksSummary", {
                            passed: passingChecks().length,
                            total: currentPr().checkItems.length,
                          })}
                        </span>
                        <Show when={failingChecks().length > 0 && !closedOrMerged()}>
                          <ui.Tooltip value={ctx.t("pr.fixCiHint")}>
                            <ui.Button
                              size="small"
                              variant="ghost"
                              icon="edit"
                              disabled={!canAsk()}
                              onClick={() => fixCi(currentPr(), failingChecks())}
                            >
                              {ctx.t("pr.fixCi")}
                            </ui.Button>
                          </ui.Tooltip>
                        </Show>
                      </div>
                      <div class="wpr-checks-list">
                        <For each={visibleChecks()}>
                          {(check) => (
                            <div class="wpr-check-row">
                              <span class="wpr-check-status" data-status={check.status}>
                                <ui.Icon
                                  name={
                                    check.status === "fail"
                                      ? "circle-x"
                                      : check.status === "pending"
                                        ? "circle-exclamation"
                                        : "circle-check"
                                  }
                                  size="small"
                                />
                              </span>
                              <span class="wpr-check-name" title={check.name}>
                                {check.name}
                              </span>
                              <Show when={check.duration !== undefined}>
                                <span class="wpr-check-dur">{formatDuration(check.duration)}</span>
                              </Show>
                              <Show when={check.url}>
                                {(url) => (
                                  <a
                                    href={url()}
                                    class="wpr-link-muted"
                                    onClick={(event) => {
                                      event.preventDefault()
                                      ctx.system.openExternal(url())
                                    }}
                                  >
                                    {ctx.t("pr.logs")} ↗
                                  </a>
                                )}
                              </Show>
                            </div>
                          )}
                        </For>
                        <Show when={hasNonPassingChecks() && passingChecks().length > 0}>
                          <button
                            type="button"
                            class="wpr-passed-toggle"
                            onClick={() => setShowPassedChecks((on) => !on)}
                          >
                            <ui.Icon name={showPassedChecks() ? "chevron-down" : "chevron-right"} size="small" />
                            <span>
                              {ctx.plural(
                                showPassedChecks() ? "pr.hidePassedChecks" : "pr.showPassedChecks",
                                passingChecks().length,
                              )}
                            </span>
                          </button>
                        </Show>
                      </div>
                    </Show>
                  </Show>

                  <Show when={activeTab() === "description"}>
                    <Show
                      when={currentPr().description?.trim()}
                      fallback={<p class="wpr-muted wpr-desc-pane">{ctx.t("pr.noDescription")}</p>}
                    >
                      {(description) => (
                        <div class="wpr-desc-pane">
                          <ui.Markdown text={description()} class="wpr-markdown" />
                        </div>
                      )}
                    </Show>
                  </Show>

                  <Show when={activeTab() === "conversation"}>
                    <div class="wpr-tab-head">
                      <span class="wpr-muted">{ctx.plural("pr.commentsCount", currentPr().conversation.length)}</span>
                      <Show when={!closedOrMerged()}>
                        <ui.Button
                          size="small"
                          variant="ghost"
                          icon="plus"
                          onClick={() => {
                            setComposingConvo((open) => !open)
                            setConvoBody("")
                          }}
                        >
                          {ctx.t("pr.addComment")}
                        </ui.Button>
                      </Show>
                    </div>
                    <Show when={composingConvo()}>
                      <div class="wpr-reply-box wpr-convo-compose">
                        <textarea
                          ref={(el) => queueMicrotask(() => el.focus())}
                          class="wpr-reply-input"
                          placeholder={ctx.t("pr.commentPlaceholder")}
                          value={convoBody()}
                          disabled={postingConvo()}
                          onInput={(event) => setConvoBody(event.currentTarget.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") {
                              event.preventDefault()
                              setComposingConvo(false)
                            } else if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                              event.preventDefault()
                              void submitPrComment(currentPr())
                            }
                          }}
                        />
                        <div class="wpr-reply-foot">
                          <span class="wpr-kbd-hint">{ctx.t("pr.shortcutPost", { key: submitShortcut })}</span>
                          <span class="wpr-spacer" />
                          <button
                            type="button"
                            class="wpr-reply-ghost"
                            disabled={postingConvo()}
                            onClick={() => setComposingConvo(false)}
                          >
                            {ctx.t("pr.cancel")}
                          </button>
                          <button
                            type="button"
                            class="wpr-reply-btn wpr-reply-primary"
                            disabled={postingConvo() || !convoBody().trim()}
                            onClick={() => void submitPrComment(currentPr())}
                          >
                            {ctx.t("pr.postComment")}
                          </button>
                        </div>
                      </div>
                    </Show>
                    <Show
                      when={currentPr().conversation.length > 0}
                      fallback={<p class="wpr-muted wpr-empty-tab">{ctx.t("pr.noConversation")}</p>}
                    >
                      <For each={currentPr().conversation}>
                        {(comment) => (
                          <article class="wpr-convo-item" classList={{ "wpr-convo-new": fresh().has(comment.url) }}>
                            <div class="wpr-comment-head">
                              <span class="wpr-author">{comment.author}</span>
                              <Show when={comment.author === currentPr().author}>
                                <span class="wpr-role-tag">{ctx.t("pr.author")}</span>
                              </Show>
                              <Show when={comment.isBot}>
                                <span class="wpr-role-tag" data-kind="bot">
                                  {ctx.t("pr.bot")}
                                </span>
                              </Show>
                              <Show when={comment.role}>{(role) => <span class="wpr-role-tag">{role()}</span>}</Show>
                              <a
                                href={comment.url}
                                class="wpr-link-muted"
                                title={ctx.t("pr.openCommentOnGitHub")}
                                onClick={(event) => {
                                  event.preventDefault()
                                  ctx.system.openExternal(comment.url)
                                }}
                              >
                                {relative(comment.created, now())} ↗
                              </a>
                              <Show when={fresh().has(comment.url)}>
                                <span class="wpr-tag" data-kind="new">
                                  {ctx.t("pr.new")}
                                </span>
                              </Show>
                            </div>
                            <CommentBody id={`c:${comment.id}`} body={comment.body} isBot={comment.isBot} />
                            <div class="wpr-convo-foot">
                              <Show when={!closedOrMerged() && !comment.isBot}>
                                <ui.Tooltip value={ctx.t("pr.fixConvoHint")}>
                                  <ui.Button
                                    size="small"
                                    variant="ghost"
                                    icon="edit"
                                    disabled={!canAsk()}
                                    onClick={() => askConversation(currentPr(), comment, "fix")}
                                  >
                                    {ctx.t("pr.fixOne")}
                                  </ui.Button>
                                </ui.Tooltip>
                              </Show>
                              <ui.Tooltip value={ctx.t("pr.askConvoHint")}>
                                <ui.Button
                                  size="small"
                                  variant="ghost"
                                  icon="comment"
                                  disabled={!canAsk()}
                                  onClick={() => askConversation(currentPr(), comment, "assess")}
                                >
                                  {ctx.t("pr.askOne")}
                                </ui.Button>
                              </ui.Tooltip>
                              <ui.Tooltip value={ctx.t("pr.attachConvoHint")}>
                                <ui.Button
                                  size="small"
                                  variant="ghost"
                                  icon="outline-quote"
                                  disabled={!canAttach()}
                                  onClick={() => attachConversation(currentPr(), comment)}
                                >
                                  {ctx.t("pr.attach")}
                                </ui.Button>
                              </ui.Tooltip>
                            </div>
                          </article>
                        )}
                      </For>
                    </Show>
                  </Show>
                </div>
                <Show when={wide() && activeTab() === "threads" && groupPaths().length > 1}>
                  <aside class="wpr-rail" aria-label={ctx.t("pr.filesRail")}>
                    <div class="wpr-rail-head">{ctx.t("pr.filesRail")}</div>
                    <For each={groupPaths()}>
                      {(path) => {
                        const badge = badgeOf(path)
                        const parts = splitPath(path)
                        const count = () => groupByPath().get(path)?.threads.length ?? 0
                        const isActive = () => resolvedActiveFile() === path
                        return (
                          <button
                            type="button"
                            class="wpr-rail-row"
                            classList={{ "wpr-rail-active": isActive() }}
                            title={path}
                            onClick={() => jumpToFile(path)}
                          >
                            <span class="wpr-file-badge" style={{ color: badge.color }}>
                              {badge.label}
                            </span>
                            <span class="wpr-rail-name">{parts.name}</span>
                            <span class="wpr-rail-count">{count()}</span>
                          </button>
                        )
                      }}
                    </For>
                  </aside>
                </Show>
              </div>
            </>
          )}
        </Show>
      </div>
    )
  }

  return { View, panelKey }
}
