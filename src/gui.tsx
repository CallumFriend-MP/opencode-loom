import { Schema } from "effect"
import { createEffect, createMemo, createSignal, For, Match, onCleanup, onMount, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { Portal } from "solid-js/web"
import {
  Command,
  createKeyed,
  MenuItem,
  Panel,
  Plugin,
  Slot,
  Store,
  Style,
  TitlebarItem,
  type PanelTab,
} from "@opencode/plugin/gui"
import type { OpenCodeClient } from "@opencode/client"
import { createChangesPanel } from "./changes-panel"
import { LeftSidebarTree, type LeftSidebarMode } from "./left-sidebar"
import { type GitBranch, type GitResult, type GitState, Loom } from "./rpc"
import changes from "./icons/changes.svg?raw"
import collapseH from "./icons/collapse-h.svg?raw"
import commit from "./icons/commit.svg?raw"
import expandH from "./icons/expand-h.svg?raw"
import folderOpen from "./icons/folder-open.svg?raw"
import changesCss from "./changes.css?inline"
import css from "./tree.css?inline"

const SERVER = "sidecar"
const PAGE_SIZE = 100
const MAX_SESSIONS = 400
const REFRESH_DEBOUNCE_MS = 300
const SESSION_STEP = 5
const WHOLE_CONVERSATION = "whole-conversation"
const GIT_DEBOUNCE_MS = 1_000
const GIT_REFRESH_MS = 10_000
const GIT_FULL_REFRESH_MS = 60_000
const GIT_EVENTS = ["session.step.ended", "session.idle", "session.shell.ended", "vcs.branch.updated"] as const

const REFRESH_EVENTS = [
  "session.created",
  "session.deleted",
  "session.archived",
  "session.unarchived",
  "session.renamed",
  "session.moved",
  "session.forked",
  "session.execution.started",
  "session.idle",
  "session.viewed",
  "session.execution.succeeded",
  "project.updated",
  "worktree.updated",
] as const

type SessionRow = {
  id: string
  title: string
  projectID: string
  directory: string
  updated: number
  idle: number | undefined
  viewed: number | undefined
  /** When the current or last run started. */
  busy: number | undefined
  /** Never prompted: no title yet and no run, as left by a new session that was opened and not used. */
  empty: boolean
}

type WorktreeGroup = {
  directory: string
  updated: number
  sessions: SessionRow[]
}

type ProjectRow = {
  id: string
  name: string
  canonical: string
  active: number
  directories: string[]
}

type ProjectGroup = {
  id: string
  name: string
  canonical: string | undefined
  updated: number
  worktrees: WorktreeGroup[]
}

const MARQUEE_PX_PER_SECOND = 45
const MARQUEE_FIRST_DELAY_MS = 400
const MARQUEE_START_PAUSE_MS = 2_000
const MARQUEE_END_PAUSE_MS = 2_000

// At rest, overflowing text keeps its start and end with an ellipsis in the middle. While the row is hovered, the full
// text slides to its end, waits, slides back, waits at the start and repeats; the first slide starts sooner.
function ScrollingText(props: { text: string; class?: string }) {
  let outer!: HTMLSpanElement
  let inner!: HTMLSpanElement
  let head!: HTMLSpanElement
  let tail!: HTMLSpanElement
  let animation: Animation | undefined
  const split = () => Math.ceil(props.text.length / 2)
  const start = () => {
    const style = getComputedStyle(outer)
    const room = outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    const distance = head.scrollWidth + tail.scrollWidth - room
    if (distance <= 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const move = (distance / MARQUEE_PX_PER_SECOND) * 1000
    const total = MARQUEE_START_PAUSE_MS + move * 2 + MARQUEE_END_PAUSE_MS
    const at = (ms: number) => ms / total
    outer.dataset.scrolling = ""
    animation = inner.animate(
      [
        { transform: "translateX(0)", offset: 0 },
        { transform: "translateX(0)", offset: at(MARQUEE_START_PAUSE_MS) },
        { transform: `translateX(-${distance}px)`, offset: at(MARQUEE_START_PAUSE_MS + move) },
        { transform: `translateX(-${distance}px)`, offset: at(MARQUEE_START_PAUSE_MS + move + MARQUEE_END_PAUSE_MS) },
        { transform: "translateX(0)", offset: 1 },
      ],
      // A negative delay skips most of the first start pause, so only the first slide begins after the short delay.
      {
        duration: total,
        delay: MARQUEE_FIRST_DELAY_MS - MARQUEE_START_PAUSE_MS,
        iterations: Infinity,
        easing: "linear",
      },
    )
  }
  const stop = () => {
    animation?.cancel()
    animation = undefined
    delete outer.dataset.scrolling
  }
  onMount(() => {
    const row = outer.closest(".wts-row") ?? outer
    row.addEventListener("mouseenter", start)
    row.addEventListener("mouseleave", stop)
    onCleanup(() => {
      stop()
      row.removeEventListener("mouseenter", start)
      row.removeEventListener("mouseleave", stop)
    })
  })
  return (
    <span ref={outer} class={`${props.class ?? "wts-label"} wts-marquee`}>
      <span ref={head} class="wts-mid-head">
        {props.text.slice(0, split())}
      </span>
      <span class="wts-mid-tail">
        <span ref={tail}>{props.text.slice(split())}</span>
      </span>
      <span ref={inner} class="wts-marquee-text">
        {props.text}
      </span>
    </span>
  )
}

const basename = (path: string) => path.replace(/\/+$/, "").split("/").pop() || path

// The two largest units, e.g. "45s", "1m 05s", "1h 23m", "1d 2h".
const formatElapsed = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const pad = (value: number) => String(value).padStart(2, "0")
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${pad(seconds % 60)}s`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${pad(Math.floor((seconds % 3600) / 60))}m`
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`
}

const relativeTime = (time: number) => {
  const minutes = Math.round((Date.now() - time) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d`
  return `${Math.round(days / 30)}mo`
}

export default Plugin.define({
  icons: { folderOpen, changes, expandH, collapseH, commit },
  stores: {
    tree: Store.global(Schema.Struct({ collapsed: Schema.Array(Schema.String) }), { collapsed: [] }),
    left: Store.global(Schema.Struct({ mode: Schema.Literals(["replace", "above", "off"]) }), { mode: "replace" }),
    marks: Store.global(Schema.Struct({ unread: Schema.Array(Schema.String) }), { unread: [] }),
    nav: Store.global(Schema.Struct({ hidden: Schema.Boolean }), { hidden: true }),
    changesView: Store.global(Schema.Struct({ files: Schema.Boolean }), { files: true }),
    changesTree: Store.global(Schema.Struct({ width: Schema.Number }), { width: 0 }),
    folders: Store.global(Schema.Struct({ hidden: Schema.Array(Schema.String) }), { hidden: [] }),
    pins: Store.global(Schema.Struct({ local: Schema.Array(Schema.String), global: Schema.Array(Schema.String) }), {
      local: [],
      global: [],
    }),
  },
  i18n: {
    en: {
      title: "Sessions",
      "command.toggle": "Show sessions",
      "command.refresh": "Refresh sessions sidebar",
      search: "Search sessions",
      empty: "No sessions",
      loading: "Loading sessions…",
      failed: "Couldn't load sessions",
      retry: "Retry",
      newSession: "New session in this worktree",
      "newSession.failed": "Couldn't create session",
      untitled: "Untitled session",
      root: "root",
      "root.description": "OpenCode's root folder for this project",
      showMore: "Show more ({{count}})",
      showLess: "Show less",
      "command.leftSidebar": "Sessions in left sidebar…",
      "left.replace": "Replace the built-in session list",
      "left.above": "Show above the built-in session list",
      "left.off": "Don't show in the left sidebar",
      "left.failed": "Sessions sidebar couldn't load",
      "left.failedDescription": "The built-in sidebar is shown instead. The side panel and ⌘⇧E still work.",
      rename: "Rename…",
      "rename.title": "Rename session",
      "rename.failed": "Couldn't rename session",
      markUnread: "Mark as unread",
      markRead: "Mark as read",
      hideFolder: "Hide folder",
      "git.pull": "Pull…",
      "git.push": "Push…",
      "git.switch": "Switch branch…",
      "git.switchTitle": "Switch branch in {{folder}}",
      "git.switchPlaceholder": "Search branches",
      "git.localBranches": "Local branches",
      "git.remoteBranches": "Remote branches",
      "git.openIn": "Checked out in {{folder}}",
      "git.branchInUse":
        "{{branch}} is already checked out in {{folder}}. Git allows a branch in only one worktree at a time.",
      "git.branchesFailed": "Couldn't list branches",
      "git.details": "Show details",
      "git.showOutput": "Show output",
      "git.hideOutput": "Hide output",
      "git.title.pull": "Pull",
      "git.title.push": "Push",
      "git.title.switch": "Switch branch",
      "git.running.pull": "Pulling…",
      "git.running.push": "Pushing…",
      "git.running.switch": "Switching to {{branch}}…",
      "git.upToDate": "Already up to date",
      "git.pulled": "Pulled",
      "git.pulledFiles.one": "Updated: 1 file changed",
      "git.pulledFiles.other": "Updated: {{count}} files changed",
      "git.pushed": "Pushed",
      "git.pushedTo": "Pushed to {{ref}}",
      "git.switchedTo": "Switched to {{branch}}",
      "git.failedGeneric": "git exited with an error",
      "git.continue": "Continue",
      "git.runningWarning":
        "A session in this folder is running. Changing files under it can confuse the agent.",
      "command.nav.show": "Show Home, Search and New session in left sidebar",
      "command.nav.hide": "Hide Home, Search and New session in left sidebar",
      pin: "Pin",
      unpin: "Unpin",
      pinGlobal: "Pin globally",
      unpinGlobal: "Unpin globally",
      pinned: "Pinned",
      running: "Running",
      waiting: "Waiting for you",
      "git.behind": "{{count}} to pull (as of the last fetch)",
      "git.ahead": "{{count}} to push",
      "git.changes": "{{count}} changed files",
      fork: "Fork…",
      archive: "Archive",
      changes: "Changes…",
      "changes.title": "Git changes",
      "changes.modeLabel": "Which changes",
      "changes.mode.unstaged": "Unstaged",
      "changes.commits": "Commits",
      "changes.allCommits": "All commits",
      "changes.noCommits": "No commits ahead of {{base}}",
      "changes.noBase": "No base branch found",
      "changes.mode.staged": "Staged",
      "changes.mode.all": "Uncommitted",
      "changes.collapseAll": "Collapse all files",
      "changes.expandAll": "Expand all files",
      "changes.expand": "Expand",
      "changes.hideFiles": "Hide file list",
      "changes.filesTooNarrow": "Widen the panel or expand it to show the file list",
      "changes.resize": "Drag to resize, double-click to reset",
      "changes.showFiles": "Show file list",
      "changes.collapse": "Collapse",
      "changes.search": "Search files",
      "changes.stageAll": "Stage all",
      "changes.filesChanged.one": "1 file changed",
      "changes.filesChanged.other": "{{count}} files changed",
      "changes.loading": "Loading…",
      "changes.none": "No changes",
      "changes.noneInMode": "No changes in this view.",
      "changes.binary": "Binary file",
      "changes.tooLarge": "This diff is too large to show",
      "changes.unmodified": "{{count}} unmodified lines",
      "changes.expandDown": "Show more lines below",
      "changes.expandUp": "Show more lines above",
      "changes.revert": "Discard changes",
      "changes.revertOne": "Discard changes in {{file}}?",
      "changes.revertMany": "Discard changes in {{count}} files?",
      "changes.revertDescription": "The file goes back to its last staged or committed version. This can't be undone.",
      "changes.revertUntracked": "New files are deleted, and changed files go back to their last staged or committed version. This can't be undone.",
      "changes.failed": "git failed",
      "archive.done": "Archived “{{title}}”",
      "archive.undo": "Undo",
      "archive.failed": "Couldn't archive session",
      "fork.title": "Fork from message",
      "fork.placeholder": "Choose where the fork starts",
      "fork.all": "Whole conversation",
      "fork.running": "Forking session…",
      "fork.failed": "Couldn't fork session",
      unreadCount: "{{count}} unread",
      "command.hidden": "Manage hidden folders…",
      "hidden.title": "Pick a folder to show again",
      "hidden.empty": "No hidden folders",
    },
  },
  setup(ctx) {
    ctx.add(Style, css)
    ctx.add(Style, changesCss)

    const server = () => ctx.servers.get(SERVER)
    const [sessions, setSessions] = createSignal<SessionRow[]>()
    const [projects, setProjects] = createSignal<ProjectRow[]>([])
    const [error, setError] = createSignal<unknown>()
    const [query, setQuery] = createSignal("")

    const loadProjects = async (client: OpenCodeClient): Promise<ProjectRow[]> => {
      const list = await client.project.list()
      return Promise.all(
        list
          .filter((project) => project.id !== "global" && !project.time.archived)
          .map(async (project) => {
            const worktrees = await client.worktree
              .list({ projectID: project.id })
              .catch(() => [])
            return {
              id: project.id,
              name: project.name || basename(project.canonical),
              canonical: project.canonical,
              active: project.time.active,
              directories: [project.canonical, ...worktrees.map((worktree) => worktree.directory)],
            }
          }),
      )
    }

    let generation = 0
    const load = async () => {
      const ref = server()
      if (!ref) return
      const current = ++generation
      try {
        const projectRows = loadProjects(ref.client)
        const rows: SessionRow[] = []
        let cursor: string | undefined
        do {
          const page = await ref.client.session.list(
            cursor ? { cursor, limit: PAGE_SIZE } : { limit: PAGE_SIZE, order: "desc", parentID: null, archived: false },
          )
          for (const info of page.data) {
            if (info.parentID || info.time.archived) continue
            rows.push({
              id: info.id,
              title: info.title || ctx.t("untitled"),
              projectID: info.projectID,
              directory: info.location.directory,
              updated: info.time.updated,
              idle: info.time.idle,
              viewed: info.time.viewed,
              busy: info.time.busy,
              empty: !info.title && info.time.idle === undefined && info.time.busy === undefined,
            })
          }
          cursor = page.cursor.next ?? undefined
        } while (cursor && rows.length < MAX_SESSIONS)
        const loadedProjects = await projectRows
        if (current !== generation) return
        setProjects(loadedProjects)
        setSessions(rows)
        setError(undefined)
      } catch (cause) {
        if (current === generation) setError(cause)
      }
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    const scheduleLoad = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void load(), REFRESH_DEBOUNCE_MS)
    }
    onCleanup(() => clearTimeout(timer))

    createKeyed(
      () => server()?.data,
      (data) => {
        void load()
        void data.project.sync()
        for (const type of REFRESH_EVENTS) onCleanup(data.on(type, scheduleLoad))
      },
    )

    const [gitStates, setGitStates] = createSignal<Record<string, GitState>>({})
    const gitDirectories = createMemo(() => {
      const hidden = new Set(ctx.stores.folders.value.hidden)
      return [
        ...new Set([
          ...projects().flatMap((project) => project.directories),
          ...(sessions() ?? []).map((session) => session.directory),
        ]),
      ]
        .filter((directory) => !hidden.has(directory))
        .sort()
    })
    // A full refresh checks every folder; the frequent one only checks repos whose status is cheap (git's file watcher
    // is on) plus folders not checked yet. Repos without the watcher wait for the next full refresh.
    let gitGeneration = 0
    let lastFullGit = 0
    const loadGit = async (full: boolean) => {
      const ref = server()
      const known = gitStates()
      const directories = full
        ? gitDirectories()
        : gitDirectories().filter((directory) => known[directory]?.watched ?? true)
      if (!ref || directories.length === 0) return
      const current = full ? ++gitGeneration : gitGeneration
      if (full) lastFullGit = Date.now()
      try {
        const { states } = (await ref.client.rpc(Loom).gitState({ directories })) as { states: GitState[] }
        if (current !== gitGeneration) return
        const fresh = Object.fromEntries(states.map((state) => [state.directory, state]))
        setGitStates((previous) => (full ? fresh : { ...previous, ...fresh }))
      } catch {
        // The server part may still be loading; the next refresh retries.
      }
    }
    let gitTimer: ReturnType<typeof setTimeout> | undefined
    const scheduleGit = () => {
      clearTimeout(gitTimer)
      gitTimer = setTimeout(() => void loadGit(true), GIT_DEBOUNCE_MS)
    }
    const gitInterval = setInterval(() => {
      if (document.hidden) return
      if (Date.now() - lastFullGit >= GIT_FULL_REFRESH_MS) scheduleGit()
      else void loadGit(false)
    }, GIT_REFRESH_MS)
    const onVisible = () => {
      if (!document.hidden) scheduleGit()
    }
    document.addEventListener("visibilitychange", onVisible)
    onCleanup(() => {
      clearTimeout(gitTimer)
      clearInterval(gitInterval)
      document.removeEventListener("visibilitychange", onVisible)
    })
    createKeyed(
      () => gitDirectories().join("\n"),
      () => scheduleGit(),
    )
    createKeyed(
      () => server()?.data,
      (data) => {
        for (const type of GIT_EVENTS) onCleanup(data.on(type, scheduleGit))
      },
    )

    // The plugin's own git check reports the branch together with the counts, so prefer it and fall back to
    // OpenCode's tracking until the first check returns or for folders it cannot read.
    const synced = new Set<string>()
    const branch = (directory: string) => {
      const state = gitStates()[directory]
      if (state) return state.branch
      const data = server()?.data
      if (!data) return undefined
      if (!synced.has(directory)) {
        synced.add(directory)
        void data.location.vcs.sync({ directory }).catch(() => synced.delete(directory))
      }
      return data.location.vcs.info({ directory })?.branch.current
    }

    const groups = createMemo<ProjectGroup[] | undefined>(() => {
      const rows = sessions()
      if (!rows) return undefined
      const needle = query().trim().toLowerCase()
      const groups = new Map<string, ProjectGroup>()
      const worktreeOf = (project: ProjectGroup, directory: string) => {
        let worktree = project.worktrees.find((item) => item.directory === directory)
        if (!worktree) {
          worktree = { directory, updated: 0, sessions: [] }
          project.worktrees.push(worktree)
        }
        return worktree
      }

      for (const info of projects()) {
        const project: ProjectGroup = {
          id: info.id,
          name: info.name,
          canonical: info.canonical,
          updated: info.active,
          worktrees: [],
        }
        for (const directory of info.directories) worktreeOf(project, directory)
        groups.set(info.id, project)
      }

      for (const row of rows) {
        if (needle && !row.title.toLowerCase().includes(needle) && !row.directory.toLowerCase().includes(needle)) {
          continue
        }
        let project = groups.get(row.projectID)
        if (!project) {
          project = { id: row.projectID, name: basename(row.directory), canonical: undefined, updated: 0, worktrees: [] }
          groups.set(row.projectID, project)
        }
        const worktree = worktreeOf(project, row.directory)
        worktree.sessions.push(row)
        worktree.updated = Math.max(worktree.updated, row.updated)
        project.updated = Math.max(project.updated, row.updated)
      }

      let list = [...groups.values()]
      const hidden = new Set(ctx.stores.folders.value.hidden)
      if (hidden.size > 0) {
        for (const project of list) {
          project.worktrees = project.worktrees.filter((worktree) => !hidden.has(worktree.directory))
        }
        list = list.filter((project) => project.worktrees.length > 0)
      }
      if (needle) {
        for (const project of list) {
          project.worktrees = project.worktrees.filter(
            (worktree) => worktree.sessions.length > 0 || worktree.directory.toLowerCase().includes(needle),
          )
        }
        list = list.filter((project) => project.worktrees.length > 0 || project.name.toLowerCase().includes(needle))
      }
      list.sort((a, b) => b.updated - a.updated)
      for (const project of list) {
        project.worktrees.sort((a, b) => {
          if (a.directory === project.canonical) return -1
          if (b.directory === project.canonical) return 1
          return b.updated - a.updated
        })
        for (const worktree of project.worktrees) worktree.sessions.sort((a, b) => b.updated - a.updated)
      }
      return list
    })

    const collapsed = (key: string) => ctx.stores.tree.value.collapsed.includes(key)
    const toggleCollapsed = (key: string) =>
      ctx.stores.tree.update((draft) => {
        const index = draft.collapsed.indexOf(key)
        if (index === -1) draft.collapsed.push(key)
        else draft.collapsed.splice(index, 1)
        return undefined
      })

    const running = (id: string) => server()?.data.session.status(id) === "running"

    // A session waits for the user when it or one of its subagents has a pending permission request or question.
    const waiting = createMemo(() => {
      const data = server()?.data
      if (!data) return new Set<string>()
      return new Set(
        [...data.session.permission.sessions(), ...data.session.form.sessions()].map((id) => data.session.root(id)),
      )
    })
    const needsAttention = (id: string) => waiting().has(id)
    // Requests that arrived before this window opened are only known once loaded; events keep them current after.
    const requestsLoaded = new Set<string>()
    createEffect(() => {
      const data = server()?.data
      if (!data) return
      for (const session of sessions() ?? []) {
        if (requestsLoaded.has(session.id) || !running(session.id)) continue
        requestsLoaded.add(session.id)
        void data.session.permission.sync(session.id).catch(() => undefined)
        void data.session.form.sync(session.id).catch(() => undefined)
      }
    })

    const [now, setNow] = createSignal(Date.now())
    const clock = setInterval(() => setNow(Date.now()), 1_000)
    onCleanup(() => clearInterval(clock))
    const elapsed = (session: SessionRow) =>
      session.busy !== undefined && (session.idle === undefined || session.busy > session.idle)
        ? formatElapsed(now() - session.busy)
        : undefined
    const activeID = () => ctx.sessions.current()?.id

    const markedUnread = (id: string) => ctx.stores.marks.value.unread.includes(id)
    const serverUnread = (session: SessionRow) =>
      session.idle !== undefined && (session.viewed === undefined || session.idle > session.viewed)
    const unread = (session: SessionRow) =>
      session.id !== activeID() && (markedUnread(session.id) || serverUnread(session))
    const setMarked = (id: string, value: boolean) =>
      ctx.stores.marks.update((draft) => {
        const index = draft.unread.indexOf(id)
        if (value && index === -1) draft.unread.push(id)
        if (!value && index !== -1) draft.unread.splice(index, 1)
        return undefined
      })
    createKeyed(activeID, (id) => {
      if (markedUnread(id)) setMarked(id, false)
    })

    const markRead = (session: SessionRow) => {
      setMarked(session.id, false)
      const ref = server()
      if (ref && serverUnread(session) && session.idle !== undefined) {
        void ref.client.session.view({ sessionID: session.id, idle: session.idle }).then(scheduleLoad)
      }
    }

    const rename = async (session: SessionRow) => {
      const title = await ctx.dialogs.prompt({ title: ctx.t("rename.title"), value: session.title })
      const ref = server()
      if (!title || title === session.title || !ref) return
      try {
        await ref.client.session.update({ sessionID: session.id, title })
        scheduleLoad()
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("rename.failed") })
      }
    }

    type MenuEntry = { label: string; run: () => void } | "separator"
    // Mirrors the app's "Fork from message": the fork keeps the history above the chosen prompt and opens with that
    // prompt back in its composer. "Whole conversation" copies everything and starts with an empty composer.
    const fork = async (session: SessionRow) => {
      const ref = server()
      if (!ref) return
      try {
        await ref.data.session.message.sync(session.id)
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("fork.failed") })
        return
      }
      const prompts = ref.data.session.message
        .list(session.id)
        .flatMap((message) => (message.type === "user" && message.text ? [message] : []))
        .reverse()
      const choice = await ctx.dialogs.select<string>({
        title: ctx.t("fork.title"),
        placeholder: ctx.t("fork.placeholder"),
        options: [
          { title: ctx.t("fork.all"), value: WHOLE_CONVERSATION },
          ...prompts.map((message) => ({
            title: message.text.replace(/\s+/g, " ").slice(0, 200),
            description: new Date(message.time.created).toLocaleString(undefined, {
              dateStyle: "short",
              timeStyle: "short",
            }),
            value: message.id,
          })),
        ],
      })
      if (choice === undefined) return
      const prompt = prompts.find((message) => message.id === choice)?.text
      const pending = ctx.toast.show({ variant: "loading", title: ctx.t("fork.running"), persistent: true })
      try {
        const forked = await ref.client.session.fork({
          sessionID: session.id,
          before: choice === WHOLE_CONVERSATION ? undefined : choice,
        })
        ctx.tabs.open({ server: SERVER, id: forked.id }, { focus: true })
        if (prompt) whenRouted(forked.id, () => ctx.screen.current()?.composer.setText(prompt))
        scheduleLoad()
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("fork.failed") })
      } finally {
        pending.dismiss()
      }
    }

    const setArchived = (sessionID: string, archived: boolean) =>
      server()
        ?.client.session.update({ sessionID, archived })
        .then(scheduleLoad)

    // Session order within a folder as the sidebar lists it: locally pinned first, then newest first.
    const folderOrder = (directory: string) => {
      const inFolder = (sessions() ?? [])
        .filter((session) => session.directory === directory && !pinnedGlobally(session.id))
        .sort((a, b) => b.updated - a.updated)
      return [...inFolder.filter((session) => pinnedLocally(session.id)), ...inFolder.filter((session) => !pinnedLocally(session.id))]
    }

    // Archiving the open session moves to its neighbour in the folder (below, else above), or a new session there.
    const archive = async (session: SessionRow) => {
      const order = folderOrder(session.directory)
      const index = order.findIndex((row) => row.id === session.id)
      const neighbour = index === -1 ? order[0] : (order[index + 1] ?? order[index - 1])
      try {
        await setArchived(session.id, true)
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("archive.failed") })
        return
      }
      if (activeID() === session.id) {
        if (neighbour) openSession(neighbour.id)
        else void newSession(session.directory, session.id)
      }
      ctx.toast.show({
        title: ctx.t("archive.done", { title: session.title }),
        actions: [
          {
            label: ctx.t("archive.undo"),
            run: () =>
              void setArchived(session.id, false)?.catch(() =>
                ctx.toast.show({ variant: "error", title: ctx.t("archive.failed") }),
              ),
          },
        ],
      })
    }

    const whenRouted = (sessionID: string, run: () => void) => {
      const started = Date.now()
      const timer = setInterval(() => {
        if (ctx.sessions.current()?.id === sessionID) {
          clearInterval(timer)
          run()
        } else if (Date.now() - started > 5000) clearInterval(timer)
      }, 50)
    }

    const [menu, setMenu] = createSignal<{ x: number; y: number; items: MenuEntry[] }>()
    // Matches tree.css: 28px items, 5px separators, 2px padding top and bottom.
    const menuHeight = (items: MenuEntry[]) =>
      items.reduce((height, entry) => height + (entry === "separator" ? 5 : 28), 4)
    const openMenu = (event: MouseEvent, items: MenuEntry[]) => {
      event.preventDefault()
      event.stopPropagation()
      setMenu({ x: event.clientX, y: event.clientY, items })
    }
    const pinnedLocally = (id: string) => ctx.stores.pins.value.local.includes(id)
    const pinnedGlobally = (id: string) => ctx.stores.pins.value.global.includes(id)
    const setPin = (id: string, scope: "local" | "global" | undefined) =>
      ctx.stores.pins.update((draft) => {
        for (const list of [draft.local, draft.global]) {
          const index = list.indexOf(id)
          if (index !== -1) list.splice(index, 1)
        }
        if (scope) draft[scope].push(id)
        return undefined
      })
    const globalPins = createMemo(() => {
      const needle = query().trim().toLowerCase()
      return (sessions() ?? [])
        .filter((session) => pinnedGlobally(session.id))
        .filter(
          (session) =>
            !needle || session.title.toLowerCase().includes(needle) || session.directory.toLowerCase().includes(needle),
        )
        .sort((a, b) => b.updated - a.updated)
    })

    const sessionMenu = (session: SessionRow): MenuEntry[] => [
      unread(session)
        ? { label: ctx.t("markRead"), run: () => markRead(session) }
        : { label: ctx.t("markUnread"), run: () => setMarked(session.id, true) },
      "separator",
      { label: ctx.t("rename"), run: () => void rename(session) },
      { label: ctx.t("fork"), run: () => void fork(session) },
      { label: ctx.t("changes"), run: () => void showChanges({ sessionID: session.id }) },
      "separator",
      pinnedLocally(session.id)
        ? { label: ctx.t("unpin"), run: () => setPin(session.id, undefined) }
        : { label: ctx.t("pin"), run: () => setPin(session.id, "local") },
      pinnedGlobally(session.id)
        ? { label: ctx.t("unpinGlobal"), run: () => setPin(session.id, undefined) }
        : { label: ctx.t("pinGlobal"), run: () => setPin(session.id, "global") },
      "separator",
      { label: ctx.t("archive"), run: () => void archive(session) },
    ]

    const hiddenFolders = () => ctx.stores.folders.value.hidden
    const setHidden = (directory: string, value: boolean) =>
      ctx.stores.folders.update((draft) => {
        const index = draft.hidden.indexOf(directory)
        if (value && index === -1) draft.hidden.push(directory)
        if (!value && index !== -1) draft.hidden.splice(index, 1)
        return undefined
      })
    const terminalText = (raw: string) =>
      raw
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => line.slice(line.lastIndexOf("\r") + 1))
        .join("\n")
        .trim()

    type GitAction = "pull" | "push" | "switch"

    // Turns git's output into one line a person can read at a glance.
    const gitSummary = (action: GitAction, result: GitResult, target?: string) => {
      const text = terminalText(result.output)
      if (!result.ok) {
        const reason = text
          .split("\n")
          .find((line) => /^(fatal|error):/.test(line))
          ?.replace(/^(fatal|error):\s*/, "")
        return reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : ctx.t("git.failedGeneric")
      }
      if (action === "pull") {
        if (/Already up.to.date/i.test(text)) return ctx.t("git.upToDate")
        const changed = /(\d+) files? changed/.exec(text)
        return changed ? ctx.plural("git.pulledFiles", Number(changed[1])) : ctx.t("git.pulled")
      }
      if (action === "push") {
        if (/Everything up-to-date/i.test(text)) return ctx.t("git.upToDate")
        const ref = /->\s+(\S+)/.exec(text)?.[1]
        return ref ? ctx.t("git.pushedTo", { ref }) : ctx.t("git.pushed")
      }
      return ctx.t("git.switchedTo", { branch: target ?? "" })
    }

    const lastLine = (raw: string) => terminalText(raw).split("\n").filter(Boolean).at(-1) ?? ""

    // Runs a git action on the server. The dialog shows progress and can be sent to the background; success closes
    // it with a notice, failure keeps it open (or reopens on request) with git's error.
    const runGit = (input: {
      action: GitAction
      directory: string
      target?: string
      start: (rpc: NonNullable<ReturnType<typeof gitRpc>>, runID: string) => Promise<GitResult>
    }) => {
      const rpc = gitRpc()
      if (!rpc) return
      const runID = crypto.randomUUID()
      const folder = basename(input.directory)
      const description = [folder, branch(input.directory)].filter(Boolean).join(" · ")
      const [output, setOutput] = createSignal("")
      const [result, setResult] = createSignal<GitResult>()
      const [expanded, setExpanded] = createSignal(false)
      let handle: { close(): void } | undefined
      const unsubscribe = rpc.events.on("output", (event) => {
        if (event.data.runID === runID) setOutput((text) => text + event.data.text)
      })

      const show = () => {
        handle = ctx.dialogs.open(() => {
          onCleanup(() => (handle = undefined))
          let log: HTMLPreElement | undefined
          const text = () => terminalText(result()?.output ?? output())
          const follow = () => queueMicrotask(() => log && (log.scrollTop = log.scrollHeight))
          return (
            <ui.Dialog
              title={ctx.t(`git.title.${input.action}`)}
              description={description}
              size="fit"
            >
              <div class="wts-git-run">
                <div class="wts-git-run-status" classList={{ "wts-git-failed": result()?.ok === false }}>
                  <Show when={result()} fallback={<span class="wts-spinner" />}>
                    {(done) => <ui.Icon name={done().ok ? "circle-check" : "circle-x"} size="small" />}
                  </Show>
                  <span>
                    {result()
                      ? gitSummary(input.action, result()!, input.target)
                      : ctx.t(`git.running.${input.action}`, { branch: input.target ?? "" })}
                  </span>
                </div>
                <Show when={!result() && lastLine(output())}>
                  {(line) => <div class="wts-git-progress">{line()}</div>}
                </Show>
                <Show when={text()}>
                  <button type="button" class="wts-more-button wts-git-toggle" onClick={() => setExpanded(!expanded())}>
                    {ctx.t(expanded() ? "git.hideOutput" : "git.showOutput")}
                  </button>
                  <Show when={expanded()}>
                    <pre ref={log} class="wts-git-log">
                      {(follow(), text())}
                    </pre>
                  </Show>
                </Show>
              </div>
            </ui.Dialog>
          )
        })
      }

      show()
      void input
        .start(rpc, runID)
        .catch((cause: unknown) => ({ ok: false, output: cause instanceof Error ? cause.message : String(cause) }))
        .then((done) => {
          unsubscribe()
          setResult(done)
          scheduleGit()
          scheduleLoad()
          const summary = gitSummary(input.action, done, input.target)
          if (done.ok) {
            handle?.close()
            ctx.toast.show({ variant: "success", title: summary, description })
            return
          }
          setExpanded(true)
          if (!handle) {
            ctx.toast.show({
              variant: "error",
              title: summary,
              description,
              actions: [{ label: ctx.t("git.details"), run: show }],
            })
          }
        })
    }
    const gitRpc = () => server()?.client.rpc(Loom)

    const confirmIfRunning = async (directory: string, title: string) => {
      const busy = (sessions() ?? []).some((session) => session.directory === directory && running(session.id))
      if (!busy) return true
      return ctx.dialogs.confirm({ title, description: ctx.t("git.runningWarning"), confirm: ctx.t("git.continue") })
    }

    const pull = async (directory: string) => {
      if (!(await confirmIfRunning(directory, ctx.t("git.title.pull")))) return
      runGit({
        action: "pull",
        directory,
        start: (rpc, runID) => rpc.gitPull({ directory, runID }) as Promise<GitResult>,
      })
    }

    const push = (directory: string) =>
      runGit({
        action: "push",
        directory,
        start: (rpc, runID) => rpc.gitPush({ directory, runID }) as Promise<GitResult>,
      })

    const switchBranch = async (directory: string) => {
      const rpc = gitRpc()
      if (!rpc) return
      let list: { current?: string; branches: GitBranch[] }
      try {
        list = (await rpc.gitBranches({ directory })) as { current?: string; branches: GitBranch[] }
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("git.branchesFailed") })
        return
      }
      const choice = await ctx.dialogs.select<GitBranch>({
        title: ctx.t("git.switchTitle", { folder: basename(directory) }),
        placeholder: ctx.t("git.switchPlaceholder"),
        options: list.branches
          .filter((branch) => branch.remote || branch.name !== list.current)
          .map((branch) => ({
            title: branch.name,
            value: branch,
            group: ctx.t(branch.remote ? "git.remoteBranches" : "git.localBranches"),
            description: branch.worktree ? ctx.t("git.openIn", { folder: basename(branch.worktree) }) : undefined,
          })),
      })
      if (!choice) return
      if (choice.worktree) {
        await ctx.dialogs.alert({
          title: ctx.t("git.switchTitle", { folder: basename(directory) }),
          description: ctx.t("git.branchInUse", { branch: choice.name, folder: choice.worktree }),
        })
        return
      }
      const target = choice.remote ? choice.name.slice(choice.name.indexOf("/") + 1) : choice.name
      if (!(await confirmIfRunning(directory, ctx.t("git.title.switch")))) return
      runGit({
        action: "switch",
        directory,
        target,
        start: (rpc, runID) =>
          rpc.gitSwitch({ directory, runID, branch: choice.name, remote: choice.remote }) as Promise<GitResult>,
      })
    }

    const folderMenu = (directory: string): MenuEntry[] => [
      { label: ctx.t("changes"), run: () => void showChanges({ directory }) },
      "separator",
      { label: ctx.t("git.pull"), run: () => void pull(directory) },
      { label: ctx.t("git.push"), run: () => push(directory) },
      { label: ctx.t("git.switch"), run: () => void switchBranch(directory) },
      "separator",
      { label: ctx.t("hideFolder"), run: () => setHidden(directory, true) },
    ]

    const ContextMenu = () => {
      const close = () => setMenu(undefined)
      const onKey = (event: KeyboardEvent) => event.key === "Escape" && close()
      const onPointer = (event: PointerEvent) => {
        if (!(event.target instanceof Element) || !event.target.closest(".wts-menu")) close()
      }
      document.addEventListener("keydown", onKey)
      document.addEventListener("pointerdown", onPointer, true)
      window.addEventListener("blur", close)
      window.addEventListener("resize", close)
      onCleanup(() => {
        document.removeEventListener("keydown", onKey)
        document.removeEventListener("pointerdown", onPointer, true)
        window.removeEventListener("blur", close)
        window.removeEventListener("resize", close)
      })
      const item = (label: string, run: () => void) => (
        <button
          type="button"
          class="wts-menu-item"
          onClick={() => {
            close()
            run()
          }}
        >
          {label}
        </button>
      )
      return (
        <Show when={menu()}>
          {(state) => (
            <Portal>
              <div
                class="wts-menu"
                role="menu"
                style={{
                  left: `${Math.min(state().x, window.innerWidth - 200)}px`,
                  top: `${Math.max(8, Math.min(state().y, window.innerHeight - menuHeight(state().items) - 8))}px`,
                }}
              >
                <For each={state().items}>
                  {(entry) =>
                    entry === "separator" ? <div class="wts-menu-separator" role="separator" /> : item(entry.label, entry.run)
                  }
                </For>
              </div>
            </Portal>
          )}
        </Show>
      )
    }
    const openSession = (id: string) => ctx.tabs.open({ server: SERVER, id }, { focus: true })
    // A draft from ctx.layout.draft runs in the app's default workspace (usually the main checkout), not the
    // directory it was opened from, so the session is created up front in the folder itself. An unused session
    // already in the folder is reopened instead, so repeated clicks don't pile up empty sessions.
    const newSession = async (directory: string, skip?: string) => {
      const ref = server()
      if (!ref) return
      const unused = (sessions() ?? [])
        .filter((session) => session.directory === directory && session.empty && session.id !== skip)
        .sort((a, b) => b.updated - a.updated)[0]
      if (unused) {
        ctx.tabs.open({ server: SERVER, id: unused.id }, { focus: true })
        return unused.id
      }
      try {
        const created = await ref.client.session.create({ location: { directory } })
        ctx.tabs.open({ server: SERVER, id: created.id }, { focus: true })
        scheduleLoad()
        return created.id
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("newSession.failed") })
      }
    }

    // The Changes panel belongs to the routed session, so this routes to a session first: the given one, or for a
    // folder an unused session there, else a new one.
    const gitChanges = createChangesPanel(ctx, {
      rpc: gitRpc,
      switchBranch: (directory) => void switchBranch(directory),
      changed: () => scheduleGit(),
      icons: { expand: ctx.icons.expandH, collapse: ctx.icons.collapseH, commit: ctx.icons.commit },
      fileList: {
        shown: () => ctx.stores.changesView.value.files,
        set: (files) => ctx.stores.changesView.set({ files }),
        width: () => ctx.stores.changesTree.value.width,
        setWidth: (width) => ctx.stores.changesTree.set({ width }),
      },
    })
    const showChanges = async (target: { sessionID: string } | { directory: string }) => {
      const sessionID = "sessionID" in target ? target.sessionID : await newSession(target.directory)
      if (!sessionID) return
      if (ctx.sessions.current()?.id !== sessionID) ctx.tabs.open({ server: SERVER, id: sessionID }, { focus: true })
      whenRouted(sessionID, () => {
        const session = ctx.sessions.current()
        if (session) ctx.layout.open(gitChanges.panelKey, session)
      })
    }

    const ui = ctx.ui
    const [limits, setLimits] = createStore<Record<string, number>>({})

    const SessionItem = (props: { session: SessionRow; folder?: boolean; onPick?: () => void }) => (
      <button
        type="button"
        class="wts-row wts-session-row"
        classList={{ "wts-active": activeID() === props.session.id, "wts-unread": unread(props.session) }}
        title={props.session.title}
        onClick={() => {
          props.onPick?.()
          openSession(props.session.id)
        }}
        onContextMenu={(event) => openMenu(event, sessionMenu(props.session))}
      >
        <Show when={pinnedLocally(props.session.id) || pinnedGlobally(props.session.id)}>
          <ui.Icon name="pin" size="small" class="wts-pin" />
        </Show>
        <ScrollingText text={props.session.title} />
        <Switch
          fallback={
            <span class="wts-muted">
              {props.folder ? basename(props.session.directory) : relativeTime(props.session.updated)}
            </span>
          }
        >
          <Match when={needsAttention(props.session.id)}>
            <span class="wts-attention" title={ctx.t("waiting")}>
              <ui.Icon name="circle-exclamation" size="small" />
            </span>
          </Match>
          <Match when={running(props.session.id)}>
            <Show when={elapsed(props.session)}>{(time) => <span class="wts-muted wts-elapsed">{time()}</span>}</Show>
            <span class="wts-spinner" title={ctx.t("running")} />
          </Match>
          <Match when={unread(props.session)}>
            <span class="wts-dot wts-dot-unread" />
          </Match>
        </Switch>
      </button>
    )

    const PinnedSection = (props: { onPick?: () => void }) => (
      <Show when={globalPins().length > 0}>
        <div class="wts-pinned">
          <div class="wts-section-label">{ctx.t("pinned")}</div>
          <For each={globalPins()}>
            {(session) => <SessionItem session={session} folder onPick={props.onPick} />}
          </For>
        </div>
      </Show>
    )

    const GitLine = (props: { directory: string }) => {
      const state = () => gitStates()[props.directory]
      const visible = () => !!state()?.behind || !!state()?.ahead || !!state()?.changes
      return (
        <Show when={visible()}>
          <span class="wts-subtext wts-git">
            <Show when={state()?.behind}>
              {(count) => (
                <span class="wts-git-item" title={ctx.t("git.behind", { count: count() })}>
                  <ui.Icon name="arrow-up" size="small" class="wts-git-icon wts-git-down" />
                  {count()}
                </span>
              )}
            </Show>
            <Show when={state()?.ahead}>
              {(count) => (
                <span class="wts-git-item" title={ctx.t("git.ahead", { count: count() })}>
                  <ui.Icon name="arrow-up" size="small" class="wts-git-icon" />
                  {count()}
                </span>
              )}
            </Show>
            <Show when={state()?.changes}>
              {(count) => (
                <span class="wts-git-item" title={ctx.t("git.changes", { count: count() })}>
                  <ui.Icon name={ctx.icons.changes} size="small" class="wts-git-icon" />
                  {count()}
                </span>
              )}
            </Show>
          </span>
        </Show>
      )
    }

    const WorktreeNode = (props: {
      project: ProjectGroup
      worktree: WorktreeGroup
      flat?: boolean
      onPick?: () => void
    }) => {
      const key = `${props.project.id}\n${props.worktree.directory}`
      const name = () => branch(props.worktree.directory) ?? basename(props.worktree.directory)
      const limit = () => limits[key] ?? SESSION_STEP
      const sessions = () => props.worktree.sessions.filter((session) => !pinnedGlobally(session.id))
      const pinned = () => sessions().filter((session) => pinnedLocally(session.id))
      const rest = () => sessions().filter((session) => !pinnedLocally(session.id))
      const shown = () => {
        if (query().trim()) return [...pinned(), ...rest()]
        const head = rest().slice(0, limit())
        const active = rest().find((session, index) => index >= limit() && session.id === activeID())
        return [...pinned(), ...head, ...(active ? [active] : [])]
      }
      const hidden = () => (query().trim() ? 0 : Math.max(0, rest().length - limit()))
      const unreadCount = () => sessions().filter(unread).length
      const anyRunning = () => sessions().some((session) => running(session.id))
      const anyWaiting = () => sessions().some((session) => needsAttention(session.id))
      return (
        <div class="wts-worktree" classList={{ "wts-flat": props.flat }}>
          <div
            class="wts-row wts-worktree-row"
            title={props.worktree.directory}
            onContextMenu={(event) => openMenu(event, folderMenu(props.worktree.directory))}
          >
            <button
              type="button"
              class="wts-worktree-toggle"
              classList={{ "wts-empty": sessions().length === 0, "wts-unread": unreadCount() > 0 }}
              onClick={() => toggleCollapsed(key)}
            >
              <Show when={!props.flat}>
                <ui.Icon name={collapsed(key) ? "chevron-right" : "chevron-down"} size="small" class="wts-chevron" />
              </Show>
              <Show
                when={!props.flat}
                fallback={
                  <>
                    <ui.Icon
                      name={collapsed(key) || sessions().length === 0 ? "folder" : ctx.icons.folderOpen}
                      size="small"
                      class="wts-folder-icon"
                    />
                    <span class="wts-stack">
                      <ScrollingText text={basename(props.worktree.directory)} />
                      <span class="wts-meta">
                        <Show when={branch(props.worktree.directory)}>
                          {(current) => <ScrollingText text={current()} class="wts-subtext wts-branch" />}
                        </Show>
                        <GitLine directory={props.worktree.directory} />
                      </span>
                    </span>
                  </>
                }
              >
                <ui.Icon name="branch" size="small" />
                <span class="wts-label">{name()}</span>
              </Show>
              <Show when={!props.flat}>
                <Show when={props.worktree.directory === props.project.canonical}>
                  <span class="wts-badge" title={ctx.t("root.description")}>
                    {ctx.t("root")}
                  </span>
                </Show>
                <span class="wts-muted">{basename(props.worktree.directory)}</span>
              </Show>
            </button>
            <span class="wts-actions">
              <button
                type="button"
                class="wts-add"
                aria-label={ctx.t("newSession")}
                title={ctx.t("newSession")}
                onClick={() => {
                  props.onPick?.()
                  void newSession(props.worktree.directory)
                }}
              >
                <ui.Icon name="plus" size="small" />
              </button>
            </span>
            <span class="wts-folder-status">
              <Show when={collapsed(key)}>
                <Switch>
                  <Match when={anyWaiting()}>
                    <span class="wts-attention" title={ctx.t("waiting")}>
                      <ui.Icon name="circle-exclamation" size="small" />
                    </span>
                  </Match>
                  <Match when={anyRunning()}>
                    <span class="wts-spinner" title={ctx.t("running")} />
                  </Match>
                  <Match when={unreadCount() > 0}>
                    <span class="wts-unread-count" title={ctx.t("unreadCount", { count: unreadCount() })}>
                      <span class="wts-dot wts-dot-unread" />
                    </span>
                  </Match>
                </Switch>
              </Show>
            </span>
          </div>
          <Show when={!collapsed(key)}>
            <For each={shown()}>
              {(session) => <SessionItem session={session} onPick={props.onPick} />}
            </For>
            <Show when={hidden() > 0 || limit() > SESSION_STEP}>
              <div class="wts-more">
                <Show when={hidden() > 0}>
                  <button type="button" class="wts-more-button" onClick={() => setLimits(key, limit() + SESSION_STEP)}>
                    {ctx.t("showMore", { count: hidden() })}
                  </button>
                </Show>
                <Show when={limit() > SESSION_STEP}>
                  <button type="button" class="wts-more-button" onClick={() => setLimits(key, SESSION_STEP)}>
                    {ctx.t("showLess")}
                  </button>
                </Show>
              </div>
            </Show>
          </Show>
        </div>
      )
    }

    const flatWorktrees = createMemo(() =>
      (groups() ?? [])
        .flatMap((project) => project.worktrees.map((worktree) => ({ project, worktree })))
        .sort(
          (a, b) =>
            basename(a.worktree.directory).localeCompare(basename(b.worktree.directory), undefined, {
              numeric: true,
              sensitivity: "base",
            }) || a.worktree.directory.localeCompare(b.worktree.directory),
        ),
    )

    const Tree = (props: { flat?: boolean; onPick?: () => void }) => (
      <div class="wts">
        <div class="wts-search">
          <ui.TextInput type="search" label={ctx.t("search")} placeholder={ctx.t("search")} value={query()} onInput={setQuery} />
        </div>
        <Show
          when={groups()}
          fallback={
            <Show
              when={error()}
              fallback={
                <div class="wts-status">
                  <ui.Loader size="small" /> {ctx.t("loading")}
                </div>
              }
            >
              <div class="wts-status">
                {ctx.t("failed")}
                <ui.Button size="small" variant="ghost" onClick={() => void load()}>
                  {ctx.t("retry")}
                </ui.Button>
              </div>
            </Show>
          }
        >
          {(list) => (
            <Show when={list().length > 0} fallback={<div class="wts-status">{ctx.t("empty")}</div>}>
              <div class="wts-list">
                <PinnedSection onPick={props.onPick} />
                <Show
                  when={props.flat}
                  fallback={
                    <For each={list()}>
                      {(project) => (
                        <div class="wts-project">
                          <button type="button" class="wts-row wts-project-row" onClick={() => toggleCollapsed(project.id)}>
                            <ui.Icon name={collapsed(project.id) ? "chevron-right" : "chevron-down"} size="small" />
                            <span class="wts-label">{project.name}</span>
                          </button>
                          <Show when={!collapsed(project.id)}>
                            <For each={project.worktrees}>
                              {(worktree) => <WorktreeNode project={project} worktree={worktree} onPick={props.onPick} />}
                            </For>
                          </Show>
                        </div>
                      )}
                    </For>
                  }
                >
                  <For each={flatWorktrees()}>
                    {(item) => (
                      <WorktreeNode project={item.project} worktree={item.worktree} flat onPick={props.onPick} />
                    )}
                  </For>
                </Show>
              </div>
            </Show>
          )}
        </Show>
      </div>
    )

    const changesTab: PanelTab = {
      id: "changes",
      get title() {
        return ctx.t("changes.title")
      },
      closable: "compact",
    }
    ctx.add(Panel, {
      id: "changes",
      region: "side",
      list: (input) => (input.open.includes("changes") ? [changesTab] : []),
      render: (props) => <gitChanges.View directory={props.session.directory} />,
    })
    ctx.add(
      MenuItem,
      (): MenuItem => {
        const session = ctx.sessions.current()
        return {
          menu: "session.panel",
          id: "changes",
          title: ctx.t("changes.title"),
          icon: "review",
          opened: !!session && ctx.layout.state(gitChanges.panelKey, session) !== "closed",
          run: () => {
            if (session) ctx.layout.open(gitChanges.panelKey, session)
          },
        }
      },
    )

    ctx.add(
      Command,
      (): Command => ({
        id: "toggle",
        title: ctx.t("command.toggle"),
        group: ctx.t("title"),
        section: "navigation",
        bind: "mod+shift+e",
        run: () => openDialog(),
      }),
    )

    // The tree's pop-up, for drafts, Home and anywhere the left sidebar isn't showing it.
    let dialog: { close(): void } | undefined
    const openDialog = () => {
      if (dialog) return dialog.close()
      dialog = ctx.dialogs.open((handle) => {
        onCleanup(() => (dialog = undefined))
        return (
          <ui.Dialog title={ctx.t("title")} size="fit">
            <div class="wts-dialog">
              <Tree flat onPick={handle.close} />
            </div>
          </ui.Dialog>
        )
      })
    }

    ctx.add(Slot, { at: "window.bottom", render: () => <ContextMenu /> })

    // Reported once per window; the built-in sidebar is already back by the time this runs.
    let sidebarErrorReported = false
    const reportSidebarError = (error: unknown) => {
      console.error("[opencode-loom] left sidebar failed", error)
      if (sidebarErrorReported) return
      sidebarErrorReported = true
      ctx.toast.show({ variant: "error", title: ctx.t("left.failed"), description: ctx.t("left.failedDescription") })
    }

    ctx.add(Slot, {
      at: "window.bottom",
      render: () => (
        <LeftSidebarTree
          mode={ctx.stores.left.value.mode}
          hideNav={ctx.stores.nav.value.hidden}
          onError={reportSidebarError}
        >
          <Tree flat />
        </LeftSidebarTree>
      ),
    })

    ctx.add(Command, () => ({
      id: "toggle-nav",
      title: ctx.t(ctx.stores.nav.value.hidden ? "command.nav.show" : "command.nav.hide"),
      group: ctx.t("title"),
      run: () => ctx.stores.nav.set({ hidden: !ctx.stores.nav.value.hidden }),
    }))

    ctx.add(Command, () => ({
      id: "hidden-folders",
      title: ctx.t("command.hidden"),
      group: ctx.t("title"),
      run: async () => {
        const folders = hiddenFolders()
        if (folders.length === 0) {
          ctx.toast.show({ title: ctx.t("hidden.empty") })
          return
        }
        const directory = await ctx.dialogs.select({
          title: ctx.t("hidden.title"),
          options: folders.map((value) => ({ title: basename(value), description: value, value })),
        })
        if (directory) setHidden(directory, false)
      },
    }))

    ctx.add(Command, () => ({
      id: "left-sidebar",
      title: ctx.t("command.leftSidebar"),
      group: ctx.t("title"),
      run: async () => {
        const modes: LeftSidebarMode[] = ["replace", "above", "off"]
        const mode = await ctx.dialogs.select({
          title: ctx.t("command.leftSidebar"),
          options: modes.map((value) => ({ title: ctx.t(`left.${value}`), value })),
          current: ctx.stores.left.value.mode,
        })
        if (mode) ctx.stores.left.set({ mode })
      },
    }))

    ctx.add(TitlebarItem, (): TitlebarItem | undefined =>
      ctx.sessions.current() ? undefined : { id: "tree", label: ctx.t("title"), icon: "sessions-stack", run: openDialog },
    )

    ctx.add(Command, () => ({
      id: "refresh",
      title: ctx.t("command.refresh"),
      group: ctx.t("title"),
      run: () => void load(),
    }))

  },
})
