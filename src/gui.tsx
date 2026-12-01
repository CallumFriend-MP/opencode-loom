import { Schema } from "effect"
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
  useContext,
} from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { Portal } from "solid-js/web"
import {
  Command,
  createKeyed,
  MenuItem,
  Panel,
  Plugin,
  Slot,
  Store,
  SettingsPage,
  Style,
  TitlebarItem,
  type PanelTab,
} from "@opencode/plugin/gui"
import type { OpenCodeClient } from "@opencode/client"
import { type AliasChoice, createAliases } from "./aliases"
import { createChangesPanel } from "./changes-panel"
import { createPrPanel } from "./pr-panel"
import { LeftSidebarTree } from "./left-sidebar"
import {
  type BranchPullRequest,
  type BranchPullRequests,
  type GitBranch,
  type GitResult,
  type GitState,
  Loom,
  type PullRequest,
  type PullRequests,
} from "./rpc"
import changes from "./icons/changes.svg?raw"
import collapseH from "./icons/collapse-h.svg?raw"
import commit from "./icons/commit.svg?raw"
import expandH from "./icons/expand-h.svg?raw"
import folderOpen from "./icons/folder-open.svg?raw"
import keyboard from "./icons/keyboard.svg?raw"
import pr from "./icons/pr.svg?raw"
import prMerged from "./icons/pr-merged.svg?raw"
import changesCss from "./changes.css?inline"
import css from "./tree.css?inline"

const SERVER = "sidecar"
const PAGE_SIZE = 100
const MAX_SESSIONS = 400
const REFRESH_DEBOUNCE_MS = 300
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
  /** Last activity: when the latest run started or ended, else when the session was created. */
  updated: number
  idle: number | undefined
  viewed: number | undefined
  /** When the current or last run started. */
  busy: number | undefined
  /** Never prompted: no title yet and no run, as left by a new session that was opened and not used. */
  empty: boolean
  /** The model the session last ran with, if any. */
  model: { providerID: string; modelID: string } | undefined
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
// Set from the plugin's settings; when off, a cut-off name shows its full text as a tooltip instead of scrolling.
const [marqueeEnabled, setMarqueeEnabled] = createSignal(true)
const FOLDER_SIZES = [13, 13.5, 14, 14.5, 15, 15.5, 16, 16.5, 17, 17.5, 18] as const
const [folderFontSize, setFolderFontSize] = createSignal(14)
const TOOLTIP_DELAY_MS = 500

type OpenApp = { id: string; label: string; openWith?: string; reveal?: true }

const openAppsFor = (os: "macos" | "windows" | "linux"): OpenApp[] => {
  if (os === "macos") {
    return [
      { id: "cursor", label: "Cursor", openWith: "Cursor" },
      { id: "vscode", label: "VS Code", openWith: "Visual Studio Code" },
      { id: "zed", label: "Zed", openWith: "Zed" },
      { id: "sublime-text", label: "Sublime Text", openWith: "Sublime Text" },
      { id: "textmate", label: "TextMate", openWith: "TextMate" },
      { id: "antigravity", label: "Antigravity", openWith: "Antigravity" },
      { id: "xcode", label: "Xcode", openWith: "Xcode" },
      { id: "android-studio", label: "Android Studio", openWith: "Android Studio" },
      { id: "terminal", label: "Terminal", openWith: "Terminal" },
      { id: "iterm2", label: "iTerm", openWith: "iTerm" },
      { id: "ghostty", label: "Ghostty", openWith: "Ghostty" },
      { id: "warp", label: "Warp", openWith: "Warp" },
      { id: "finder", label: "Finder", reveal: true },
    ]
  }
  if (os === "windows") {
    return [
      { id: "cursor", label: "Cursor", openWith: "cursor" },
      { id: "vscode", label: "VS Code", openWith: "code" },
      { id: "zed", label: "Zed", openWith: "zed" },
      { id: "sublime-text", label: "Sublime Text", openWith: "Sublime Text" },
      { id: "windows-terminal", label: "Windows Terminal", openWith: "wt" },
      { id: "powershell", label: "PowerShell", openWith: "powershell" },
      { id: "finder", label: "File Explorer", reveal: true },
    ]
  }
  return [
    { id: "cursor", label: "Cursor", openWith: "cursor" },
    { id: "vscode", label: "VS Code", openWith: "code" },
    { id: "zed", label: "Zed", openWith: "zed" },
    { id: "sublime-text", label: "Sublime Text", openWith: "Sublime Text" },
    { id: "finder", label: "File Manager", reveal: true },
  ]
}

let measureCtx: CanvasRenderingContext2D | null | undefined

const textWidth = (text: string, font: string, letterSpacing: number) => {
  if (measureCtx === undefined) measureCtx = document.createElement("canvas").getContext("2d")
  if (!measureCtx) return 0
  measureCtx.font = font
  const width = measureCtx.measureText(text).width
  return letterSpacing && text.length > 1 ? width + letterSpacing * (text.length - 1) : width
}

const fontOf = (style: CSSStyleDeclaration) =>
  style.font || `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`

// Character-accurate middle ellipsis so letters are never sliced in half and spaces never hug the ellipsis.
const middleEllipsis = (text: string, maxWidth: number, font: string, letterSpacing: number) => {
  if (!text || maxWidth <= 0) return text
  if (textWidth(text, font, letterSpacing) <= maxWidth) return text
  const format = (chars: number) => {
    const left = Math.ceil(chars / 2)
    const right = Math.floor(chars / 2)
    const head = text.slice(0, left).trimEnd()
    const tail = right > 0 ? text.slice(text.length - right).trimStart() : ""
    return `${head}…${tail}`
  }
  let lo = 1
  let hi = text.length - 1
  let best = "…"
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const candidate = format(mid)
    if (textWidth(candidate, font, letterSpacing) <= maxWidth) {
      best = candidate
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

function ScrollingText(props: { text: string; class?: string; ellipsis?: "middle" | "end" }) {
  let outer!: HTMLSpanElement
  let inner!: HTMLSpanElement
  let animation: Animation | undefined
  // The window doesn't show native title tooltips, so a cut-off name that doesn't scroll draws its own.
  let tipTimer: ReturnType<typeof setTimeout> | undefined
  const [tip, setTip] = createSignal<{ x: number; y: number }>()
  const [display, setDisplay] = createSignal(props.text)
  const scrolls = () => marqueeEnabled() && !matchMedia("(prefers-reduced-motion: reduce)").matches
  const update = () => {
    if (props.ellipsis === "end") {
      setDisplay(props.text)
      return
    }
    if (!outer) return
    const style = getComputedStyle(outer)
    const room = outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 1
    if (room <= 0) {
      setDisplay(props.text)
      return
    }
    const spacing = parseFloat(style.letterSpacing)
    setDisplay(middleEllipsis(props.text, room, fontOf(style), Number.isFinite(spacing) ? spacing : 0))
  }
  const cutOff = () => (props.ellipsis === "end" ? outer.scrollWidth > outer.clientWidth : display() !== props.text)
  createEffect(() => {
    props.text
    props.ellipsis
    folderFontSize()
    update()
  })
  const showTip = () => {
    if (scrolls()) return
    tipTimer = setTimeout(() => {
      if (scrolls() || !cutOff()) return
      const rect = outer.getBoundingClientRect()
      setTip({ x: rect.left, y: rect.bottom + 4 })
    }, TOOLTIP_DELAY_MS)
  }
  const hideTip = () => {
    clearTimeout(tipTimer)
    setTip(undefined)
  }
  const start = () => {
    if (!scrolls()) return
    const style = getComputedStyle(outer)
    const room = outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    outer.dataset.scrolling = ""
    const distance = inner.scrollWidth - room
    if (distance <= 0) {
      delete outer.dataset.scrolling
      return
    }
    const move = (distance / MARQUEE_PX_PER_SECOND) * 1000
    const total = MARQUEE_START_PAUSE_MS + move * 2 + MARQUEE_END_PAUSE_MS
    const at = (ms: number) => ms / total
    animation = inner.animate(
      [
        { transform: "translateX(0)", offset: 0 },
        { transform: "translateX(0)", offset: at(MARQUEE_START_PAUSE_MS) },
        {
          transform: `translateX(-${distance}px)`,
          offset: at(MARQUEE_START_PAUSE_MS + move),
        },
        {
          transform: `translateX(-${distance}px)`,
          offset: at(MARQUEE_START_PAUSE_MS + move + MARQUEE_END_PAUSE_MS),
        },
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
    let resize: ResizeObserver | undefined
    let classes: MutationObserver | undefined
    if (props.ellipsis !== "end") {
      resize = new ResizeObserver(update)
      resize.observe(outer)
      // Re-measure if unread/active toggles change font-weight without changing box width.
      classes = new MutationObserver(update)
      classes.observe(row, { attributes: true, attributeFilter: ["class"] })
      void document.fonts?.ready.then(update)
      update()
    }
    row.addEventListener("mouseenter", start)
    row.addEventListener("mouseleave", stop)
    outer.addEventListener("mouseenter", showTip)
    outer.addEventListener("mouseleave", hideTip)
    onCleanup(() => {
      stop()
      hideTip()
      resize?.disconnect()
      classes?.disconnect()
      row.removeEventListener("mouseenter", start)
      row.removeEventListener("mouseleave", stop)
      outer.removeEventListener("mouseenter", showTip)
      outer.removeEventListener("mouseleave", hideTip)
    })
  })
  return (
    <span ref={outer} class={`${props.class ?? "wts-label"} wts-marquee`}>
      <span class="wts-mid-display">{display()}</span>
      <span ref={inner} class="wts-marquee-text">
        {props.text}
      </span>
      <Show when={tip()}>
        {(at) => (
          <Portal>
            <div
              class="wts-tooltip"
              role="tooltip"
              style={{
                left: `${Math.max(8, Math.min(at().x, window.innerWidth - 328))}px`,
                top: `${Math.min(at().y, window.innerHeight - 40)}px`,
              }}
            >
              {props.text}
            </div>
          </Portal>
        )}
      </Show>
    </span>
  )
}

// Folder paths come from the OS, so Windows paths use backslashes.
const basename = (path: string) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() || path

// The two largest units, e.g. "45s", "1m 05s", "1h 23m", "1d 2h".
const RUN_GRACE_MS = 2_000
const RECENT_MODELS = 5
const PR_TABS_KEPT = 50
const PRS_STALE_MS = 60_000
const PRS_REFRESH_MS = 180_000
// How recently the view may have left a session for its archive event to still count as archiving the open session.
const CLOSED_TAB_WINDOW_MS = 3_000
const GIT_FETCH_TICK_MS = 30_000

const formatElapsed = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const pad = (value: number) => String(value).padStart(2, "0")
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${pad(seconds % 60)}s`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${pad(Math.floor((seconds % 3600) / 60))}m`
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`
}

const relativeTime = (time: number, now: number) => {
  const minutes = Math.round((now - time) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d`
  return `${Math.round(days / 30)}mo`
}

export default Plugin.define({
  icons: { folderOpen, changes, expandH, collapseH, commit, keyboard, pr, prMerged },
  stores: {
    tree: Store.global(Schema.Struct({ collapsed: Schema.Array(Schema.String) }), { collapsed: [] }),
    left: Store.global(Schema.Struct({ mode: Schema.Literals(["replace", "above", "off"]) }), { mode: "replace" }),
    marks: Store.global(Schema.Struct({ unread: Schema.Array(Schema.String) }), { unread: [] }),
    nav: Store.global(Schema.Struct({ hidden: Schema.Boolean }), {
      hidden: true,
    }),
    // Replaced by afterCreate; read once to carry an earlier "on" over.
    settings: Store.global(Schema.Struct({ modelPicker: Schema.Boolean }), { modelPicker: false }),
    afterCreate: Store.global(Schema.Struct({ do: Schema.Literals(["nothing", "picker", "alias"]) }), {
      do: "nothing",
    }),
    aliases: Store.global(
      Schema.Struct({
        list: Schema.Array(
          Schema.Struct({
            id: Schema.String,
            name: Schema.String,
            providerID: Schema.String,
            modelID: Schema.String,
            variant: Schema.String,
          }),
        ),
      }),
      { list: [] },
    ),
    // The pull request each session's PR tab shows; the most recent PR_TABS_KEPT sessions are remembered.
    prTabs: Store.global(
      Schema.Struct({
        list: Schema.Array(Schema.Struct({ session: Schema.String, repo: Schema.String, number: Schema.Number })),
      }),
      { list: [] },
    ),
    marquee: Store.global(Schema.Struct({ enabled: Schema.Boolean }), { enabled: true }),
    layout: Store.global(Schema.Struct({ by: Schema.Literals(["folders", "sessions"]) }), { by: "folders" }),
    branchLine: Store.global(Schema.Struct({ shown: Schema.Boolean }), { shown: true }),
    gitLine: Store.global(Schema.Struct({ shown: Schema.Boolean }), { shown: true }),
    activityTime: Store.global(Schema.Struct({ shown: Schema.Boolean }), { shown: true }),
    folderSize: Store.global(Schema.Struct({ px: Schema.Number }), { px: 14 }),
    openIn: Store.global(Schema.Struct({ app: Schema.String }), { app: "none" }),
    folderOrder: Store.global(Schema.Struct({ by: Schema.Literals(["name", "recent"]) }), { by: "name" }),
    afterArchive: Store.global(Schema.Struct({ go: Schema.Literals(["previous", "next", "stay"]) }), {
      go: "previous",
    }),
    perFolder: Store.global(Schema.Struct({ count: Schema.Number }), { count: 5 }),
    popupTab: Store.global(Schema.Struct({ open: Schema.Literals(["last", "all", "active"]) }), { open: "last" }),
    shiftTab: Store.global(Schema.Struct({ enabled: Schema.Boolean }), { enabled: true }),
    // Minutes between background fetches of each repo; 0 turns fetching off.
    fetch: Store.global(Schema.Struct({ minutes: Schema.Number }), { minutes: 3 }),
    changesView: Store.global(Schema.Struct({ files: Schema.Boolean }), {
      files: true,
    }),
    changesTree: Store.global(Schema.Struct({ width: Schema.Number }), {
      width: 0,
    }),
    folders: Store.global(Schema.Struct({ hidden: Schema.Array(Schema.String) }), { hidden: [] }),
    pins: Store.global(
      Schema.Struct({
        local: Schema.Array(Schema.String),
        global: Schema.Array(Schema.String),
      }),
      {
        local: [],
        global: [],
      },
    ),
  },
  i18n: {
    en: {
      title: "Sessions",
      "command.toggle": "Show sessions",
      "command.refresh": "Refresh sessions sidebar",
      search: "Search sessions",
      empty: "No sessions",
      "dialog.all": "All",
      "dialog.active": "Active",
      "dialog.new": "New",
      "dialog.prs": "PRs",
      "hints.title": "Keyboard shortcuts",
      "hints.tabs": "switch tab",
      "hints.move": "move",
      "hints.open": "open",
      "hints.create": "create",
      "hints.search": "search",
      "hints.close": "close",
      "hints.back": "back",
      "prs.search": "Search pull requests",
      "prs.refresh": "Refresh",
      "prs.repos.one": "{{count}} GitHub repo",
      "prs.repos.other": "{{count}} GitHub repos",
      "prs.missing": "Install the GitHub CLI (gh) to see your pull requests here.",
      "prs.loggedOut": "The GitHub CLI isn't signed in. Run gh auth login in a terminal, then refresh.",
      "prs.failed": "Couldn't load pull requests: {{message}}",
      "prs.noRepos": "None of your folders has a GitHub origin remote.",
      "prs.none": "You have no open or draft pull requests in these repos.",
      "prs.noMatch": "No matching pull requests",
      "prs.draft": "Draft",
      "prs.approved": "Approved",
      "prs.changes": "Changes requested",
      "prs.reviewRequired": "Review required",
      "prs.checksPassed": "Checks passed",
      "prs.checksFailed": "Checks failed",
      "prs.checksRunning": "Checks running",
      "prs.comments.one": "{{count}} comment",
      "prs.comments.other": "{{count}} comments",
      "prs.unresolved.one": "{{count}} unresolved review thread",
      "prs.unresolved.other": "{{count}} unresolved review threads",
      "prs.open": "{{count}} open",
      "pr.title": "Pull request",
      "pr.otherBranch": "This folder is on {{current}}, not the PR's branch {{branch}}.",
      "pr.switchBranch": "Switch branch",
      "pr.openOnGitHub": "Open on GitHub",
      "pr.fixOne": "Fix",
      "pr.fixOneHint": "Ask the agent to fix this, push, reply on the thread and resolve it",
      "pr.fixAll": "Fix all",
      "pr.fixAllHint": "Ask the agent to fix every unresolved thread, push, reply on each and resolve them",
      "pr.fixOnePrompt":
        "Address this unresolved review thread on my pull request. First check that the folder is on the branch {{branch}}; if it isn't, stop and tell me. If the comment calls for a code change, make the smallest change that resolves it, run the relevant checks, commit with a one-line message and push. Then reply on the thread with a short note on what changed, written as the PR author, and resolve the thread, using the commands given. If you think the comment shouldn't lead to a code change, don't change code, reply or resolve; tell me why and stop.",
      "pr.fixAllPrompt":
        "Address these {{count}} unresolved review threads on my pull request, one at a time. First check that the folder is on the branch {{branch}}; if it isn't, stop and tell me. For each thread that calls for a code change, make the smallest change that resolves it and run the relevant checks. Commit with one-line messages and push once at the end. Then reply on each fixed thread with a short note on what changed, written as the PR author, and resolve it, using the commands given. Skip any thread you think shouldn't lead to a code change: leave it unreplied and unresolved, and tell me why at the end.",
      "pr.askOne": "Ask agent",
      "pr.askOneHint": "Send this thread to the agent and ask it to assess the comment and suggest options",
      "pr.askAll": "Ask agent about all",
      "pr.askAllHint": "Send every unresolved thread to the agent and ask it to assess each and suggest options",
      "pr.askOnePrompt":
        "Assess this unresolved review thread on my pull request. Explain what the reviewer is asking for, say whether you think it's valid, and suggest a few options for addressing or answering it, with their trade-offs. Don't change any code yet.",
      "pr.askAllPrompt":
        "Assess each of these {{count}} unresolved review threads on my pull request. For each one, explain what the reviewer is asking for, say whether you think it's valid, and suggest options for addressing or answering it, with their trade-offs. Then suggest an order to work through them. Don't change any code yet.",
      "pr.new": "New",
      "pr.newThread": "New thread",
      "pr.newCount": "{{count}} new",
      "pr.markSeen": "Mark as seen",
      "pr.none": "Pick a pull request in the Sessions pop-up's PRs tab.",
      "pr.open": "Open",
      "pr.merged": "Merged",
      "pr.closed": "Closed",
      "pr.conflicts": "Conflicts",
      "pr.author": "Author",
      "pr.branches": "Branch",
      "pr.size": "Changes",
      "pr.files.one": "1 file",
      "pr.files.other": "{{count}} files",
      "pr.updated": "Updated",
      "pr.unresolved": "Unresolved comments",
      "pr.allResolved": "No unresolved review threads.",
      "pr.outdated": "Outdated",
      "dialog.searchFolders": "Search folders",
      "dialog.noFolders": "No matching folders",
      "dialog.noActive": "Nothing running, waiting for you or unread",
      loading: "Loading sessions…",
      failed: "Couldn't load sessions",
      retry: "Retry",
      newSession: "New session in this worktree",
      "settings.title": "Loom",
      "settings.sessions": "Sessions",
      "settings.sidebar": "Left sidebar",
      "settings.git": "Git",
      "settings.popup": "Sessions pop-up",
      "settings.shortcut": "Keyboard shortcut",
      "settings.shortcutDescription":
        "Opens and closes the Sessions pop-up from anywhere. Change it in Settings › Shortcuts.",
      "settings.popupTab": "Opens on",
      "settings.popupTabDescription": "Which tab the Sessions pop-up shows when it opens.",
      "settings.popupTab.last": "The last tab used",
      "settings.popupTab.all": "All",
      "settings.popupTab.active": "Active, when anything is active",
      "settings.shiftTab": "Shift+Tab opens the pop-up",
      "settings.shiftTabDescription":
        "Works in the message box and on the page, not in text fields, dialogs or menus. Shift+Tab then no longer moves focus backwards there.",
      "settings.fetch": "Fetch in the background",
      "settings.fetchDescription":
        "Runs git fetch for each repo while OpenCode is focused, so the incoming-commit count stays current. Turn it off if each fetch asks your SSH agent for approval.",
      "settings.fetch.0": "Off",
      "settings.fetch.1": "Every minute",
      "settings.fetch.3": "Every 3 minutes",
      "settings.fetch.10": "Every 10 minutes",
      "settings.leftMode": "Show in left sidebar",
      "settings.afterArchive": "After archiving the open session",
      "settings.afterArchiveDescription":
        "Where to go when the session you're in is archived. Without one to go back to, the session below it in the folder opens (or above, if it was last); when the folder has none left, a new session opens there.",
      "settings.afterArchive.previous": "Open the previous session",
      "settings.afterArchive.next": "Open the session below it",
      "settings.afterArchive.stay": "Stay on the archived session",
      "settings.marquee": "Scroll long names on hover",
      "settings.marqueeDescription":
        "A cut-off folder, branch or session name scrolls to show the rest. When off, hovering shows the full name as a tooltip.",
      "settings.layout": "Session list",
      "settings.layoutDescription":
        "Group sessions under their folders, or list every session in one list, most recent first, with its folder name at the end of the row. Applies to the left sidebar and the pop-up's All tab.",
      "settings.layout.folders": "Grouped by folder",
      "settings.layout.sessions": "All sessions, most recent first",
      "settings.branchLine": "Show branch under folders",
      "settings.branchLineDescription": "The folder's current git branch, under its name.",
      "settings.gitLine": "Show git counts under folders",
      "settings.gitLineDescription":
        "Commits to pull (↓), commits to push (↑) and changed files (✱) next to each folder's branch. Clicking one runs Pull, Push or Changes.",
      "settings.activityTime": "Show last activity time",
      "settings.activityTimeDescription":
        "How long ago each session last ran, in the left sidebar. Always shown in the pop-up.",
      "settings.folderSize": "Folder name size",
      "settings.folderSizeDescription": "Text size for folder names in the left sidebar and the pop-up's All tab.",
      "settings.openIn": "Open folder in",
      "settings.openInDescription": "Adds an Open in… item to each folder's right-click menu.",
      "settings.openIn.none": "Off",
      "openIn.menu": "Open in {{app}}",
      "openIn.failed": "Couldn't open in {{app}}",
      "settings.folderOrder": "Folder order",
      "settings.folderOrderDescription":
        "How folders are sorted in the left sidebar and the pop-up's All tab. Most recent puts the folder whose session last worked first.",
      "settings.folderOrder.name": "Alphabetical",
      "settings.folderOrder.recent": "Most recent activity first",
      "settings.perFolder": "Sessions per folder",
      "settings.perFolderDescription":
        "How many sessions each folder lists before Show more, which then adds the same number again. Also applies to the pop-up's All tab.",
      "settings.leftModeDescription":
        "Loom's session list replaces the app's own in the left sidebar. When off, the app's list comes back and Loom stays in the ⌘⇧E pop-up.",
      "settings.modelPicker": "After creating a session",
      "settings.modelPickerDescription":
        "What happens after + in the sidebar or a folder in the pop-up's New tab. Model aliases are set up below.",
      "settings.afterCreate.nothing": "Nothing",
      "settings.afterCreate.picker": "Open OpenCode's model picker",
      "settings.afterCreate.alias": "Pick a model alias",
      "aliases.title": "Model aliases",
      "aliases.description":
        "Named models, such as Review or Coding, to pick from when you create a session. Choose Pick a model alias above to use them.",
      "aliases.empty": "No model aliases yet",
      "aliases.add": "Add alias…",
      "aliases.edit": "Edit alias",
      "aliases.new": "New model alias",
      "aliases.model": "Model",
      "aliases.noModels": "No matching models",
      "aliases.delete": "Delete",
      "aliases.deleteTitle": "Delete the alias “{{name}}”?",
      "aliases.moveUp": "Move up",
      "aliases.moveDown": "Move down",
      "aliases.name": "Name",
      "aliases.namePlaceholder": "Review, Coding…",
      "aliases.searchModels": "Search models",
      "aliases.recent": "Recent",
      "aliases.reasoning": "Reasoning",
      "aliases.loading": "Loading models…",
      "aliases.cancel": "Cancel",
      "aliases.save": "Save",
      "aliases.unavailable": "Not available: {{model}}",
      "aliases.failed": "Couldn't set the model for “{{name}}”; the session uses its default model.",
      "aliases.back": "Back to folders",
      "aliases.stepTitle": "New session in {{folder}}",
      "aliases.searchAliases": "Search aliases",
      "aliases.defaultModel": "Default model",
      "aliases.otherModel": "Other model…",
      "newSession.failed": "Couldn't create session",
      untitled: "Untitled session",
      root: "root",
      "root.description": "OpenCode's root folder for this project",
      showMore: "Show more ({{count}})",
      showLess: "Show less",
      "command.leftShow": "Show Loom in left sidebar",
      "command.leftHide": "Hide Loom from left sidebar",
      "left.failed": "Sessions sidebar couldn't load",
      "left.failedDescription": "The built-in sidebar is shown instead. The ⌘⇧E pop-up still works.",
      rename: "Rename",
      "rename.title": "Rename session",
      "rename.failed": "Couldn't rename session",
      markUnread: "Mark as unread",
      markRead: "Mark as read",
      hideFolder: "Hide folder",
      "git.pull": "Pull",
      "git.push": "Push",
      "git.switch": "Switch branch",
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
      "git.runningWarning": "A session in this folder is running. Changing files under it can confuse the agent.",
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
      fork: "Fork",
      archive: "Archive",
      changes: "Changes",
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
      "changes.copyPath": "Copy path",
      "changes.copied": "Copied",
      "changes.copiedRange": "Copied {{range}}",
      "changes.explain": "Explain",
      "changes.explainLines": "Explain {{range}}",
      "changes.explainPrompt":
        "Briefly explain the changes in this file in a few plain sentences, like a teammate summarizing a diff. Skip headings and boilerplate—I'll ask follow-ups if needed. Don't make any code changes.",
      "changes.explainLinesPrompt":
        "Briefly explain only the selected lines above in a few plain sentences, like a teammate summarizing a diff. Skip headings and boilerplate—I'll ask follow-ups if needed. Don't make any code changes.",
      "changes.revertAll": "Discard all changes",
      "changes.revertFolder": "Discard changes in this folder",
      "changes.revertOne": "Discard changes in {{file}}?",
      "changes.revertMany": "Discard changes in {{count}} files?",
      "changes.revertDescription": "The file goes back to its last staged or committed version. This can't be undone.",
      "changes.revertUntracked":
        "New files are deleted, and changed files go back to their last staged or committed version. This can't be undone.",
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
      "hidden.title": "Hidden folders",
      "hidden.description":
        "Folders hidden with Hide folder in the sidebar. Their sessions and git status stay out of Loom.",
      "hidden.empty": "No hidden folders",
      "hidden.show": "Show",
    },
  },
  setup(ctx) {
    ctx.add(Style, css)
    ctx.add(Style, changesCss)

    const server = () => ctx.servers.get(SERVER)
    const [sessions, setSessions] = createSignal<SessionRow[]>()
    const sessionsById = createMemo(() => new Map((sessions() ?? []).map((row) => [row.id, row])))
    const [projects, setProjects] = createSignal<ProjectRow[]>([])
    const [error, setError] = createSignal<unknown>()
    const [query, setQuery] = createSignal("")
    const [dialogQuery, setDialogQuery] = createSignal("")

    const loadProjects = async (client: OpenCodeClient): Promise<ProjectRow[]> => {
      const list = await client.project.list()
      return Promise.all(
        list
          .filter((project) => project.id !== "global" && !project.time.archived)
          .map(async (project) => {
            const worktrees = await client.worktree.list({ projectID: project.id }).catch(() => [])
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
            cursor
              ? { cursor, limit: PAGE_SIZE }
              : {
                  limit: PAGE_SIZE,
                  order: "desc",
                  parentID: null,
                  archived: false,
                },
          )
          for (const info of page.data) {
            if (info.parentID || info.time.archived) continue
            rows.push({
              id: info.id,
              title: info.title || ctx.t("untitled"),
              projectID: info.projectID,
              directory: info.location.directory,
              // time.updated also moves on renames, reads and moves, so it doesn't say when the session last worked.
              updated: Math.max(info.time.busy ?? 0, info.time.idle ?? 0) || info.time.created,
              idle: info.time.idle,
              viewed: info.time.viewed,
              busy: info.time.busy,
              empty: !info.title && info.time.idle === undefined && info.time.busy === undefined,
              model: info.model ? { providerID: info.model.providerID, modelID: info.model.id } : undefined,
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

    // Asks the server to fetch, while this window is focused; the server decides which repos are due, so frequent
    // asks from several windows still fetch each repo at most once per period.
    const fetchRemotes = async () => {
      const ref = server()
      const directories = gitDirectories()
      const minutes = ctx.stores.fetch.value.minutes
      if (!ref || minutes <= 0 || directories.length === 0 || document.hidden || !document.hasFocus()) return
      try {
        const { fetched } = (await ref.client.rpc(Loom).gitFetch({ directories, periodMs: minutes * 60_000 })) as {
          fetched: string[]
        }
        if (fetched.length > 0) scheduleGit()
      } catch {
        // The server part may still be loading; the next tick retries.
      }
    }
    const fetchInterval = setInterval(() => void fetchRemotes(), GIT_FETCH_TICK_MS)
    const onFocus = () => void fetchRemotes()
    window.addEventListener("focus", onFocus)
    onCleanup(() => {
      clearInterval(fetchInterval)
      window.removeEventListener("focus", onFocus)
    })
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

    const [branchPrs, setBranchPrs] = createSignal<Record<string, BranchPullRequest>>({})
    let branchPrsDisabled = false
    let branchPrsGen = 0
    const branchPairs = createMemo(() =>
      gitDirectories().flatMap((directory) => {
        const current = branch(directory)
        return current ? [{ directory, branch: current }] : []
      }),
    )
    const loadBranchPrs = async (force = false) => {
      const ref = server()
      const folders = branchPairs()
      if (!ref || folders.length === 0) return
      if (branchPrsDisabled && !force) return
      const current = ++branchPrsGen
      try {
        const result = (await ref.client.rpc(Loom).githubBranchPullRequests({ folders })) as BranchPullRequests
        if (current !== branchPrsGen) return
        if (result.status === "missing" || result.status === "logged-out") {
          branchPrsDisabled = true
          setBranchPrs({})
          return
        }
        if (result.status === "ok") {
          branchPrsDisabled = false
          setBranchPrs(result.prs)
        }
      } catch {
        // The server part may still be loading; the next refresh retries.
      }
    }
    let branchPrTimer: ReturnType<typeof setTimeout> | undefined
    const scheduleBranchPrs = (force = false) => {
      clearTimeout(branchPrTimer)
      branchPrTimer = setTimeout(() => void loadBranchPrs(force), GIT_DEBOUNCE_MS)
    }
    createKeyed(
      () =>
        branchPairs()
          .map((item) => `${item.directory}\0${item.branch}`)
          .join("\n"),
      () => scheduleBranchPrs(),
    )
    const branchPrInterval = setInterval(() => {
      if (!document.hidden && document.hasFocus()) void loadBranchPrs()
    }, PRS_REFRESH_MS)
    onCleanup(() => {
      clearTimeout(branchPrTimer)
      clearInterval(branchPrInterval)
    })
    const branchPr = (directory: string) => {
      const current = branchPrs()[directory]
      return current && current.branch === branch(directory) ? current : undefined
    }

    const folderMatches = (directory: string, needle: string) =>
      basename(directory).toLowerCase().includes(needle) ||
      (ctx.stores.branchLine.value.shown && (branch(directory) ?? "").toLowerCase().includes(needle))

    const groupsFor = (needle: string): ProjectGroup[] | undefined => {
      const rows = sessions()
      if (!rows) return undefined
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
        if (needle && !row.title.toLowerCase().includes(needle) && !folderMatches(row.directory, needle)) {
          continue
        }
        let project = groups.get(row.projectID)
        if (!project) {
          project = {
            id: row.projectID,
            name: basename(row.directory),
            canonical: undefined,
            updated: 0,
            worktrees: [],
          }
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
            (worktree) => worktree.sessions.length > 0 || folderMatches(worktree.directory, needle),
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
    }

    const collapsed = (key: string) => ctx.stores.tree.value.collapsed.includes(key)
    const toggleCollapsed = (key: string) =>
      ctx.stores.tree.update((draft) => {
        const index = draft.collapsed.indexOf(key)
        if (index === -1) draft.collapsed.push(key)
        else draft.collapsed.splice(index, 1)
        return undefined
      })
    const expandDirectory = (directory: string) => {
      const suffix = `\n${directory}`
      if (!ctx.stores.tree.value.collapsed.some((key) => key.endsWith(suffix))) return
      ctx.stores.tree.update((draft) => {
        for (let index = draft.collapsed.length - 1; index >= 0; index--) {
          if (draft.collapsed[index].endsWith(suffix)) draft.collapsed.splice(index, 1)
        }
        return undefined
      })
    }

    // A session counts as running while it or any of its subagents runs, or it has queued prompts, as in the app's own
    // sidebar. Handoffs between a parent and its subagents leave short gaps with nothing running, so a run is only over
    // once the family has been quiet for RUN_GRACE_MS; until then it keeps its spinner and its start time.
    const busyRoots = createMemo(() => {
      const data = server()?.data
      if (!data) return new Set<string>()
      const roots = new Set(data.session.active().map((id) => data.session.root(id)))
      for (const session of sessions() ?? []) {
        if (data.session.pending.list(session.id).some((item) => item.type !== "synthetic")) roots.add(session.id)
      }
      return roots
    })
    const [runs, setRuns] = createStore<Record<string, { start: number; quietSince?: number }>>({})
    const graceTimers = new Map<string, ReturnType<typeof setTimeout>>()
    onCleanup(() => graceTimers.forEach(clearTimeout))
    const runStart = (id: string) => {
      const live = server()?.data.session.get(id)?.time
      const row = (sessions() ?? []).find((session) => session.id === id)
      const busy = live?.busy ?? row?.busy
      const idle = live?.idle ?? row?.idle
      return busy !== undefined && (idle === undefined || busy > idle) ? busy : Date.now()
    }
    createEffect(() => {
      const roots = busyRoots()
      for (const id of roots) {
        clearTimeout(graceTimers.get(id))
        graceTimers.delete(id)
        if (!runs[id]) setRuns(id, { start: runStart(id) })
        else if (runs[id].quietSince !== undefined) setRuns(id, "quietSince", undefined)
      }
      for (const id of Object.keys(runs)) {
        if (roots.has(id) || graceTimers.has(id)) continue
        setRuns(id, "quietSince", Date.now())
        graceTimers.set(
          id,
          setTimeout(() => {
            graceTimers.delete(id)
            setRuns(id, undefined!)
          }, RUN_GRACE_MS),
        )
      }
    })
    const running = (id: string) => !!runs[id]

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
    const elapsed = (session: SessionRow) => {
      const run = runs[session.id]
      return run ? formatElapsed(Math.max(0, now() - run.start)) : undefined
    }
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
      const title = await ctx.dialogs.prompt({
        title: ctx.t("rename.title"),
        value: session.title,
      })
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
      const pending = ctx.toast.show({
        variant: "loading",
        title: ctx.t("fork.running"),
        persistent: true,
      })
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
      server()?.client.session.update({ sessionID, archived }).then(scheduleLoad)

    // Session order within a folder as the sidebar lists it: locally pinned first, then newest first.
    const folderOrder = (directory: string) => {
      const inFolder = (sessions() ?? [])
        .filter((session) => session.directory === directory && !pinnedGlobally(session.id))
        .sort((a, b) => b.updated - a.updated)
      return [
        ...inFolder.filter((session) => pinnedLocally(session.id)),
        ...inFolder.filter((session) => !pinnedLocally(session.id)),
      ]
    }

    // Sessions this window showed, most recent last, for going back to the previous one after an archive.
    const visited: string[] = []
    // The session shown before the latest switch, with the history as it was then: OpenCode's own archive closes the
    // session's tab, so its archive event arrives after the view has already moved on.
    let lastSwitch: { from: string | undefined; history: string[]; at: number } | undefined
    let shown: string | undefined
    createEffect(() => {
      const id = activeID()
      if (id === shown) return
      lastSwitch = { from: shown, history: [...visited], at: Date.now() }
      shown = id
      if (!id) return
      const index = visited.indexOf(id)
      if (index !== -1) visited.splice(index, 1)
      visited.push(id)
      if (visited.length > 50) visited.shift()
    })

    // Archiving the open session goes where the setting says: the session open before it, or the one below it in the
    // folder; failing that, a neighbour in the folder, else a new session there. Or it stays put.
    // Where to go once `session` is archived, worked out while it is still listed.
    const leaveTarget = (session: SessionRow, history: readonly string[] = visited) => {
      const order = folderOrder(session.directory)
      const index = order.findIndex((row) => row.id === session.id)
      const after = ctx.stores.afterArchive.value.go
      const listed = new Set((sessions() ?? []).map((row) => row.id))
      const previous =
        after === "previous" ? [...history].reverse().find((id) => id !== session.id && listed.has(id)) : undefined
      const neighbour = index === -1 ? order[0] : (order[index + 1] ?? order[index - 1])
      return { stay: after === "stay", target: previous ?? neighbour?.id }
    }
    const leave = (session: SessionRow, plan: ReturnType<typeof leaveTarget>, wasOpen = activeID() === session.id) => {
      if (!wasOpen || plan.stay) return
      if (plan.target) openSession(plan.target)
      else void newSession(session.directory, { skip: session.id })
    }

    // Archives started here move on themselves; others (the app's ⌘⇧S, another window) are caught by the event.
    const archivingHere = new Set<string>()
    createKeyed(
      () => server()?.data,
      (data) => {
        onCleanup(
          data.on("session.archived", (event) => {
            const id = event.data.sessionID
            if (archivingHere.has(id)) return
            const session = (sessions() ?? []).find((row) => row.id === id)
            if (!session) return
            if (id === activeID()) return leave(session, leaveTarget(session))
            if (lastSwitch?.from === id && Date.now() - lastSwitch.at < CLOSED_TAB_WINDOW_MS)
              leave(session, leaveTarget(session, lastSwitch.history), true)
          }),
        )
      },
    )

    const archive = async (session: SessionRow) => {
      const plan = leaveTarget(session)
      archivingHere.add(session.id)
      try {
        await setArchived(session.id, true)
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("archive.failed") })
        return
      } finally {
        setTimeout(() => archivingHere.delete(session.id), 5_000)
      }
      leave(session, plan)
      ctx.toast.show({
        title: ctx.t("archive.done", { title: session.title }),
        actions: [
          {
            label: ctx.t("archive.undo"),
            run: () =>
              void setArchived(session.id, false)?.catch(() =>
                ctx.toast.show({
                  variant: "error",
                  title: ctx.t("archive.failed"),
                }),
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

    const [menu, setMenu] = createSignal<{
      x: number
      y: number
      items: MenuEntry[]
    }>()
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
    const pinsFor = (needle: string) =>
      (sessions() ?? [])
        .filter((session) => pinnedGlobally(session.id))
        .filter(
          (session) =>
            !needle ||
            session.title.toLowerCase().includes(needle) ||
            basename(session.directory).toLowerCase().includes(needle),
        )
        .sort((a, b) => b.updated - a.updated)

    const sessionMenu = (session: SessionRow): MenuEntry[] => [
      unread(session)
        ? { label: ctx.t("markRead"), run: () => markRead(session) }
        : {
            label: ctx.t("markUnread"),
            run: () => setMarked(session.id, true),
          },
      "separator",
      { label: ctx.t("rename"), run: () => void rename(session) },
      { label: ctx.t("fork"), run: () => void fork(session) },
      {
        label: ctx.t("changes"),
        run: () => void showChanges({ sessionID: session.id }),
      },
      "separator",
      pinnedLocally(session.id)
        ? { label: ctx.t("unpin"), run: () => setPin(session.id, undefined) }
        : { label: ctx.t("pin"), run: () => setPin(session.id, "local") },
      pinnedGlobally(session.id)
        ? {
            label: ctx.t("unpinGlobal"),
            run: () => setPin(session.id, undefined),
          }
        : {
            label: ctx.t("pinGlobal"),
            run: () => setPin(session.id, "global"),
          },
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
            <ui.Dialog title={ctx.t(`git.title.${input.action}`)} description={description} size="fit">
              <div class="wts-git-run">
                <div class="wts-git-run-status" classList={{ "wts-git-failed": result()?.ok === false }}>
                  <Show when={result()} fallback={<span class="wts-spinner" />}>
                    {(done) => <ui.Icon name={done().ok ? "circle-check" : "circle-x"} size="small" />}
                  </Show>
                  <span>
                    {result()
                      ? gitSummary(input.action, result()!, input.target)
                      : ctx.t(`git.running.${input.action}`, {
                          branch: input.target ?? "",
                        })}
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
        .catch((cause: unknown) => ({
          ok: false,
          output: cause instanceof Error ? cause.message : String(cause),
        }))
        .then((done) => {
          unsubscribe()
          setResult(done)
          scheduleGit()
          const summary = gitSummary(input.action, done, input.target)
          if (done.ok) {
            scheduleBranchPrs(true)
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
      return ctx.dialogs.confirm({
        title,
        description: ctx.t("git.runningWarning"),
        confirm: ctx.t("git.continue"),
      })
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
        list = (await rpc.gitBranches({ directory })) as {
          current?: string
          branches: GitBranch[]
        }
      } catch {
        ctx.toast.show({
          variant: "error",
          title: ctx.t("git.branchesFailed"),
        })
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
          description: ctx.t("git.branchInUse", {
            branch: choice.name,
            folder: choice.worktree,
          }),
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
          rpc.gitSwitch({
            directory,
            runID,
            branch: choice.name,
            remote: choice.remote,
          }) as Promise<GitResult>,
      })
    }

    const desktopApps = ctx.desktop ? openAppsFor(ctx.desktop.os) : []
    const [installedApps, setInstalledApps] = createSignal<Set<string>>()
    if (ctx.desktop) {
      const desktop = ctx.desktop
      void Promise.all(
        desktopApps.map(async (app) =>
          app.reveal || !app.openWith
            ? app.id
            : (await desktop.installed(app.openWith).catch(() => false))
              ? app.id
              : undefined,
        ),
      ).then((ids) => setInstalledApps(new Set(ids.filter((id): id is string => !!id))))
    }
    const availableOpenApps = createMemo(() => {
      const installed = installedApps()
      const selected = ctx.stores.openIn.value.app
      if (!installed) return desktopApps
      return desktopApps.filter((app) => installed.has(app.id) || app.id === selected)
    })
    const selectedOpenApp = () => desktopApps.find((app) => app.id === ctx.stores.openIn.value.app)
    const openInApp = async (directory: string, app: OpenApp) => {
      const desktop = ctx.desktop
      if (!desktop) return
      try {
        if (app.reveal) {
          const ok = await desktop.reveal(directory)
          if (!ok) ctx.toast.show({ variant: "error", title: ctx.t("openIn.failed", { app: app.label }) })
        } else {
          await desktop.launch(directory, app.openWith)
        }
      } catch (cause) {
        ctx.toast.show({
          variant: "error",
          title: ctx.t("openIn.failed", { app: app.label }),
          description: cause instanceof Error ? cause.message : undefined,
        })
      }
    }

    const folderMenu = (directory: string): MenuEntry[] => {
      const app = selectedOpenApp()
      return [
        { label: ctx.t("changes"), run: () => void showChanges({ directory }) },
        ...(app && ctx.desktop
          ? [{ label: ctx.t("openIn.menu", { app: app.label }), run: () => void openInApp(directory, app) }]
          : []),
        "separator",
        { label: ctx.t("git.pull"), run: () => void pull(directory) },
        { label: ctx.t("git.push"), run: () => push(directory) },
        { label: ctx.t("git.switch"), run: () => void switchBranch(directory) },
        "separator",
        { label: ctx.t("hideFolder"), run: () => setHidden(directory, true) },
      ]
    }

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
                    entry === "separator" ? (
                      <div class="wts-menu-separator" role="separator" />
                    ) : (
                      item(entry.label, entry.run)
                    )
                  }
                </For>
              </div>
            </Portal>
          )}
        </Show>
      )
    }
    const openSession = (id: string) => ctx.tabs.open({ server: SERVER, id }, { focus: true })
    // Tracks sessions created solely to open the Git changes panel, so their collapsed folders stay collapsed.
    const changesCreating = new Map<string, number>()
    const changesSessions = new Set<string>()
    createKeyed(
      () => server()?.data,
      (data) => {
        onCleanup(
          data.on("session.created", (event) => {
            if (event.data.parentID) return
            const directory = event.data.location.directory
            if (!directory) return
            if (changesSessions.has(event.data.sessionID) || (changesCreating.get(directory) ?? 0) > 0) return
            expandDirectory(directory)
          }),
        )
      },
    )

    // A draft from ctx.layout.draft runs in the app's default workspace (usually the main checkout), not the
    // directory it was opened from, so the session is created up front in the folder itself. An unused session
    // already in the folder is reopened instead, so repeated clicks don't pile up empty sessions.
    const newSession = async (directory: string, options?: { skip?: string; keepCollapsed?: boolean }) => {
      const ref = server()
      if (!ref) return
      const unused = (sessions() ?? [])
        .filter((session) => session.directory === directory && session.empty && session.id !== options?.skip)
        .sort((a, b) => b.updated - a.updated)[0]
      if (unused) {
        if (!options?.keepCollapsed) expandDirectory(directory)
        ctx.tabs.open({ server: SERVER, id: unused.id }, { focus: true })
        return unused.id
      }
      if (options?.keepCollapsed) changesCreating.set(directory, (changesCreating.get(directory) ?? 0) + 1)
      try {
        const created = await ref.client.session.create({
          location: { directory },
        })
        if (options?.keepCollapsed) {
          changesSessions.add(created.id)
          setTimeout(() => changesSessions.delete(created.id), 5000)
        } else {
          expandDirectory(directory)
        }
        ctx.tabs.open({ server: SERVER, id: created.id }, { focus: true })
        scheduleLoad()
        return created.id
      } catch {
        ctx.toast.show({ variant: "error", title: ctx.t("newSession.failed") })
      } finally {
        if (options?.keepCollapsed) {
          const left = (changesCreating.get(directory) ?? 1) - 1
          if (left > 0) changesCreating.set(directory, left)
          else changesCreating.delete(directory)
        }
      }
    }

    // The Changes panel belongs to the routed session, so this routes to a session first: the given one, or for a
    // folder the current session when it belongs to that folder, else an unused or new session there.
    const gitChanges = createChangesPanel(ctx, {
      rpc: gitRpc,
      switchBranch: (directory) => void switchBranch(directory),
      changed: () => scheduleGit(),
      icons: {
        expand: ctx.icons.expandH,
        collapse: ctx.icons.collapseH,
        commit: ctx.icons.commit,
      },
      fileList: {
        shown: () => ctx.stores.changesView.value.files,
        set: (files) => ctx.stores.changesView.set({ files }),
        width: () => ctx.stores.changesTree.value.width,
        setWidth: (width) => ctx.stores.changesTree.set({ width }),
      },
    })
    const showChanges = async (target: { sessionID: string } | { directory: string }) => {
      const current = ctx.sessions.current()
      const sessionID =
        "sessionID" in target
          ? target.sessionID
          : current?.directory === target.directory
            ? current.id
            : await newSession(target.directory, { keepCollapsed: true })
      if (!sessionID) return
      if (ctx.sessions.current()?.id !== sessionID) ctx.tabs.open({ server: SERVER, id: sessionID }, { focus: true })
      whenRouted(sessionID, () => {
        const session = ctx.sessions.current()
        if (session) ctx.layout.open(gitChanges.panelKey, session)
      })
    }

    const ui = ctx.ui
    const [limits, setLimits] = createStore<Record<string, number>>({})
    const sessionStep = () => ctx.stores.perFolder.value.count
    createEffect(() => setMarqueeEnabled(ctx.stores.marquee.value.enabled))
    createEffect(() => {
      const px = ctx.stores.folderSize.value.px
      setFolderFontSize(px)
      const style = document.documentElement.style
      style.setProperty("--wts-folder-size", `${px}px`)
      style.setProperty("--wts-folder-tracking", px > 13 ? `${(-0.005 * (px - 13)).toFixed(3)}em` : "0")
      style.setProperty("--wts-folder-icon-top", `${Math.max(0.5, (px * 1.25 - 14) / 2).toFixed(1)}px`)
      style.setProperty("--wts-folder-line-height", `${Math.max(16, Math.round(px * 1.25))}px`)
    })

    const SessionItem = (props: {
      id: string
      folder?: boolean
      context?: boolean
      hidePin?: boolean
      onPick?: () => void
    }) => {
      const search = useContext(SearchContext)
      const session = () => sessionsById().get(props.id)
      return (
        <Show when={session()}>
          {(row) => (
            <button
              type="button"
              class="wts-row wts-session-row"
              classList={{
                "wts-active": activeID() === row().id,
                "wts-unread": unread(row()),
              }}
              title={row().title}
              onClick={() => {
                props.onPick?.()
                openSession(row().id)
              }}
              onContextMenu={(event) => openMenu(event, sessionMenu(row()))}
            >
              <Show when={!props.hidePin && (pinnedLocally(row().id) || pinnedGlobally(row().id))}>
                <ui.Icon name="pin" size="small" class="wts-pin" />
              </Show>
              <ScrollingText text={row().title} ellipsis="end" />
              <span
                class="wts-add wts-archive"
                role="button"
                tabIndex={0}
                aria-label={ctx.t("archive")}
                title={ctx.t("archive")}
                onClick={(event) => {
                  event.stopPropagation()
                  void archive(row())
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return
                  event.preventDefault()
                  event.stopPropagation()
                  void archive(row())
                }}
              >
                <ui.Icon name="archive" size="small" />
              </span>
              <Show when={props.context}>
                <span class="wts-muted wts-context" title={branch(row().directory) ?? row().directory}>
                  {basename(row().directory)}
                </span>
              </Show>
              <Switch
                fallback={
                  <Show when={props.folder || !search.sidebar || ctx.stores.activityTime.value.shown}>
                    <span class="wts-muted">
                      {props.folder ? basename(row().directory) : relativeTime(row().updated, now())}
                    </span>
                  </Show>
                }
              >
                <Match when={needsAttention(row().id)}>
                  <span class="wts-attention" title={ctx.t("waiting")}>
                    <ui.Icon name="circle-exclamation" size="small" />
                  </span>
                </Match>
                <Match when={running(row().id)}>
                  <Show when={elapsed(row())}>{(time) => <span class="wts-muted wts-elapsed">{time()}</span>}</Show>
                  <span class="wts-spinner" title={ctx.t("running")} />
                </Match>
                <Match when={unread(row())}>
                  <span class="wts-dot wts-dot-unread" />
                </Match>
              </Switch>
            </button>
          )}
        </Show>
      )
    }

    const PinnedSection = (props: { onPick?: () => void }) => {
      const search = useContext(SearchContext)
      return (
        <Show when={search.globalPinIds().length > 0}>
          <div class="wts-pinned">
            <div class="wts-section-label">{ctx.t("pinned")}</div>
            <For each={search.globalPinIds()}>{(id) => <SessionItem id={id} folder onPick={props.onPick} />}</For>
          </div>
        </Show>
      )
    }

    // The counts sit inside the folder's toggle button, so they are spans acting as buttons rather than nested buttons.
    const GitItem = (props: { title: string; class?: string; run: () => void; children: JSX.Element }) => {
      const activate = (event: Event) => {
        event.preventDefault()
        event.stopPropagation()
        props.run()
      }
      return (
        <span
          class={props.class ? `wts-git-item ${props.class}` : "wts-git-item"}
          role="button"
          tabIndex={0}
          title={props.title}
          onClick={activate}
          onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && activate(event)}
        >
          {props.children}
        </span>
      )
    }

    const GitLine = (props: { directory: string; onPick?: () => void }) => {
      const state = () => gitStates()[props.directory]
      const visible = () =>
        ctx.stores.gitLine.value.shown && (!!state()?.behind || !!state()?.ahead || !!state()?.changes)
      const then = (action: () => void) => () => {
        props.onPick?.()
        action()
      }
      return (
        <Show when={visible()}>
          <span class="wts-subtext wts-git">
            <Show when={state()?.behind}>
              {(count) => (
                <GitItem
                  title={`${ctx.t("git.behind", { count: count() })} · ${ctx.t("git.pull")}`}
                  run={then(() => void pull(props.directory))}
                >
                  <ui.Icon name="arrow-up" size="small" class="wts-git-icon wts-git-down" />
                  {count()}
                </GitItem>
              )}
            </Show>
            <Show when={state()?.ahead}>
              {(count) => (
                <GitItem
                  title={`${ctx.t("git.ahead", { count: count() })} · ${ctx.t("git.push")}`}
                  run={then(() => push(props.directory))}
                >
                  <ui.Icon name="arrow-up" size="small" class="wts-git-icon" />
                  {count()}
                </GitItem>
              )}
            </Show>
            <Show when={state()?.changes}>
              {(count) => (
                <GitItem
                  title={`${ctx.t("git.changes", { count: count() })} · ${ctx.t("changes")}`}
                  run={then(() => void showChanges({ directory: props.directory }))}
                >
                  <ui.Icon name={ctx.icons.changes} size="small" class="wts-git-icon" />
                  {count()}
                </GitItem>
              )}
            </Show>
          </span>
        </Show>
      )
    }

    const WorktreeNode = (props: {
      id: string
      item: () => { project: ProjectGroup; worktree: WorktreeGroup } | undefined
      flat?: boolean
      onPick?: () => void
    }) => {
      const search = useContext(SearchContext)
      const key = props.id
      return (
        <Show when={props.item()}>
          {(entry) => {
            const directory = () => entry().worktree.directory
            const name = () => branch(directory()) ?? basename(directory())
            const limit = () => limits[key] ?? sessionStep()
            const sessions = () => entry().worktree.sessions.filter((session) => !pinnedGlobally(session.id))
            const pinned = () => sessions().filter((session) => pinnedLocally(session.id))
            const rest = () => sessions().filter((session) => !pinnedLocally(session.id))
            const shown = () => {
              if (search.query().trim()) return [...pinned(), ...rest()]
              const head = rest().slice(0, limit())
              const active = rest().find((session, index) => index >= limit() && session.id === activeID())
              return [...pinned(), ...head, ...(active ? [active] : [])]
            }
            const shownIds = createMemo(() => shown().map((session) => session.id))
            const hidden = () => (search.query().trim() ? 0 : Math.max(0, rest().length - limit()))
            const unreadCount = () => sessions().filter(unread).length
            const anyRunning = () => sessions().some((session) => running(session.id))
            const anyWaiting = () => sessions().some((session) => needsAttention(session.id))
            return (
              <div
                class="wts-worktree"
                classList={{ "wts-flat": props.flat, "wts-collapsed": collapsed(key) || shownIds().length === 0 }}
              >
                <div
                  class="wts-row wts-worktree-row"
                  // A collapsed folder stands in for the open session it hides.
                  classList={{
                    "wts-active": collapsed(key) && sessions().some((session) => session.id === activeID()),
                  }}
                  title={directory()}
                  onContextMenu={(event) => openMenu(event, folderMenu(directory()))}
                >
                  <button
                    type="button"
                    class="wts-worktree-toggle"
                    classList={{
                      "wts-empty": sessions().length === 0,
                      "wts-unread": unreadCount() > 0,
                    }}
                    onClick={() => toggleCollapsed(key)}
                  >
                    <Show when={!props.flat}>
                      <ui.Icon
                        name={collapsed(key) ? "chevron-right" : "chevron-down"}
                        size="small"
                        class="wts-chevron"
                      />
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
                            <ScrollingText text={basename(directory())} />
                            <span class="wts-meta">
                              <Show
                                when={
                                  (ctx.stores.branchLine.value.shown || ctx.stores.gitLine.value.shown) &&
                                  branchPr(directory())
                                }
                              >
                                {(current) => (
                                  <GitItem
                                    class={`wts-branch-pr wts-branch-pr-${current().state}`}
                                    title={`#${current().number} · ${ctx.t(
                                      current().state === "draft"
                                        ? "prs.draft"
                                        : current().state === "merged"
                                          ? "pr.merged"
                                          : "pr.open",
                                    )} · ${current().title}`}
                                    run={() => {
                                      props.onPick?.()
                                      void openFolderPr(directory(), current())
                                    }}
                                  >
                                    <ui.Icon
                                      name={current().state === "merged" ? ctx.icons.prMerged : ctx.icons.pr}
                                      size="small"
                                      class="wts-git-icon"
                                    />
                                  </GitItem>
                                )}
                              </Show>
                              <Show when={ctx.stores.branchLine.value.shown && branch(directory())}>
                                {(current) => <ScrollingText text={current()} class="wts-subtext wts-branch" />}
                              </Show>
                              <GitLine directory={directory()} onPick={props.onPick} />
                            </span>
                          </span>
                        </>
                      }
                    >
                      <ui.Icon name="branch" size="small" />
                      <span class="wts-label">{name()}</span>
                    </Show>
                    <Show when={!props.flat}>
                      <Show when={directory() === entry().project.canonical}>
                        <span class="wts-badge" title={ctx.t("root.description")}>
                          {ctx.t("root")}
                        </span>
                      </Show>
                      <span class="wts-muted">{basename(directory())}</span>
                    </Show>
                  </button>
                  <span class="wts-actions">
                    <button
                      type="button"
                      class="wts-add"
                      aria-label={ctx.t("newSession")}
                      title={ctx.t("newSession")}
                      onClick={() => {
                        pickFolder(directory(), props.onPick)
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
                  <For each={shownIds()}>{(id) => <SessionItem id={id} onPick={props.onPick} />}</For>
                  <Show when={hidden() > 0 || limit() > sessionStep()}>
                    <div class="wts-more">
                      <Show when={hidden() > 0}>
                        <button
                          type="button"
                          class="wts-more-button"
                          onClick={() => setLimits(key, limit() + sessionStep())}
                        >
                          {ctx.t("showMore", { count: hidden() })}
                        </button>
                      </Show>
                      <Show when={limit() > sessionStep()}>
                        <button type="button" class="wts-more-button" onClick={() => setLimits(key, sessionStep())}>
                          {ctx.t("showLess")}
                        </button>
                      </Show>
                    </div>
                  </Show>
                </Show>
              </div>
            )
          }}
        </Show>
      )
    }

    // Alphabetical by folder name, or most recent session activity first (folders without sessions last, alphabetical).
    const flatOf = (list: ProjectGroup[] | undefined) => {
      const recent = ctx.stores.folderOrder.value.by === "recent"
      return (list ?? [])
        .flatMap((project) =>
          project.worktrees.map((worktree) => ({ key: `${project.id}\n${worktree.directory}`, project, worktree })),
        )
        .sort(
          (a, b) =>
            (recent ? b.worktree.updated - a.worktree.updated : 0) ||
            basename(a.worktree.directory).localeCompare(basename(b.worktree.directory), undefined, {
              numeric: true,
              sensitivity: "base",
            }) ||
            a.worktree.directory.localeCompare(b.worktree.directory),
        )
    }

    // The left sidebar and the pop-up each keep their own search; components read theirs from SearchContext.
    // Lists expose stable string keys alongside lookup maps so reloads update rows in place without remounting DOM.
    const makeSearch = (query: () => string, set: (value: string) => void, sidebar: boolean) => {
      const needle = createMemo(() => query().trim().toLowerCase())
      const groups = createMemo(() => groupsFor(needle()))
      const flatWorktrees = createMemo(() => flatOf(groups()))
      const recentSessions = createMemo(() =>
        (groups() ?? [])
          .flatMap((project) => project.worktrees.flatMap((worktree) => worktree.sessions))
          .filter((session) => !pinnedGlobally(session.id))
          .sort((a, b) => b.updated - a.updated),
      )
      const globalPins = createMemo(() => pinsFor(needle()))
      return {
        sidebar,
        query,
        set,
        groups,
        projectIds: createMemo(() => (groups() ?? []).map((project) => project.id)),
        projectById: createMemo(() => new Map((groups() ?? []).map((project) => [project.id, project]))),
        flatWorktreeKeys: createMemo(() => flatWorktrees().map((item) => item.key)),
        flatWorktreeByKey: createMemo(() => new Map(flatWorktrees().map((item) => [item.key, item]))),
        recentSessionIds: createMemo(() => recentSessions().map((session) => session.id)),
        globalPinIds: createMemo(() => globalPins().map((session) => session.id)),
      }
    }
    const sidebarSearch = makeSearch(query, setQuery, true)
    const dialogSearch = makeSearch(dialogQuery, setDialogQuery, false)
    const SearchContext = createContext(sidebarSearch)

    const Tree = (props: { flat?: boolean; onPick?: () => void }) => {
      const search = useContext(SearchContext)
      let scrollTimer: ReturnType<typeof setTimeout> | undefined
      onCleanup(() => clearTimeout(scrollTimer))
      const syncFade = (element: HTMLElement) => {
        element.toggleAttribute("data-fade-top", element.scrollTop > 2)
        element.toggleAttribute("data-fade-bottom", element.scrollTop + element.clientHeight < element.scrollHeight - 2)
      }
      const bindList = (element: HTMLDivElement) => {
        let frame = 0
        const schedule = () => {
          if (frame) return
          frame = requestAnimationFrame(() => {
            frame = 0
            syncFade(element)
          })
        }
        const resize = new ResizeObserver(schedule)
        resize.observe(element)
        const mutations = new MutationObserver(schedule)
        mutations.observe(element, { childList: true, subtree: true })
        schedule()
        onCleanup(() => {
          cancelAnimationFrame(frame)
          resize.disconnect()
          mutations.disconnect()
        })
      }
      const onScroll = (event: Event) => {
        const element = event.currentTarget as HTMLElement
        syncFade(element)
        element.dataset.scrolling = ""
        clearTimeout(scrollTimer)
        scrollTimer = setTimeout(() => delete element.dataset.scrolling, 700)
      }
      return (
        <div class="wts">
          <div class="wts-search">
            <ui.TextInput
              type="search"
              label={ctx.t("search")}
              placeholder={ctx.t("search")}
              value={search.query()}
              onInput={search.set}
            />
          </div>
          <Show
            when={search.groups()}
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
                <div class="wts-list" ref={bindList} onScroll={onScroll}>
                  <PinnedSection onPick={props.onPick} />
                  <Show
                    when={props.flat}
                    fallback={
                      <For each={search.projectIds()}>
                        {(projectID) => (
                          <Show when={search.projectById().get(projectID)}>
                            {(project) => (
                              <div class="wts-project">
                                <button
                                  type="button"
                                  class="wts-row wts-project-row"
                                  onClick={() => toggleCollapsed(projectID)}
                                >
                                  <ui.Icon
                                    name={collapsed(projectID) ? "chevron-right" : "chevron-down"}
                                    size="small"
                                  />
                                  <span class="wts-label">{project().name}</span>
                                </button>
                                <Show when={!collapsed(projectID)}>
                                  <For each={project().worktrees.map((worktree) => worktree.directory)}>
                                    {(directory) => (
                                      <WorktreeNode
                                        id={`${projectID}\n${directory}`}
                                        item={() => {
                                          const current = project()
                                          const worktree = current.worktrees.find(
                                            (item) => item.directory === directory,
                                          )
                                          return worktree ? { project: current, worktree } : undefined
                                        }}
                                        onPick={props.onPick}
                                      />
                                    )}
                                  </For>
                                </Show>
                              </div>
                            )}
                          </Show>
                        )}
                      </For>
                    }
                  >
                    <Show
                      when={ctx.stores.layout.value.by === "sessions"}
                      fallback={
                        <For each={search.flatWorktreeKeys()}>
                          {(key) => (
                            <WorktreeNode
                              id={key}
                              item={() => search.flatWorktreeByKey().get(key)}
                              flat
                              onPick={props.onPick}
                            />
                          )}
                        </For>
                      }
                    >
                      <div class="wts-recent">
                        <For each={search.recentSessionIds()}>
                          {(id) => <SessionItem id={id} context onPick={props.onPick} />}
                        </For>
                      </div>
                    </Show>
                  </Show>
                </div>
              </Show>
            )}
          </Show>
        </div>
      )
    }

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
      render: (props) => <gitChanges.View sessionID={props.session.id} directory={props.session.directory} />,
    })
    const setPrTarget = (session: string, target: { repo: string; number: number }) =>
      ctx.stores.prTabs.update((draft) => {
        const index = draft.list.findIndex((item) => item.session === session)
        if (index !== -1) draft.list.splice(index, 1)
        draft.list.push({ session, ...target })
        if (draft.list.length > PR_TABS_KEPT) draft.list.splice(0, draft.list.length - PR_TABS_KEPT)
        return undefined
      })
    const prTargetOf = (sessionID: string) => ctx.stores.prTabs.value.list.find((item) => item.session === sessionID)
    const prPanel = createPrPanel(ctx, {
      rpc: gitRpc,
      targetOf: prTargetOf,
      branchOf: (directory) => branch(directory),
      switchBranch: (directory) => void switchBranch(directory),
    })
    ctx.add(Panel, {
      id: "pr",
      region: "side",
      list: (input) => {
        if (!input.open.includes("pr")) return []
        const pr = prTargetOf(input.session.id)
        return [{ id: "pr", title: pr ? `#${pr.number}` : ctx.t("pr.title"), closable: "compact" } satisfies PanelTab]
      },
      render: (props) => <prPanel.View sessionID={props.session.id} directory={props.session.directory} />,
    })

    ctx.add(MenuItem, (): MenuItem => {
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
    })

    ctx.add(Command, (): Command => ({
      id: "toggle",
      title: ctx.t("command.toggle"),
      group: ctx.t("title"),
      section: "navigation",
      bind: "mod+shift+e",
      run: () => openDialog(),
    }))

    // Shift+Tab also opens the pop-up, except where it still has a job: moving back through form fields, and inside
    // dialogs, menus and lists. The message box and plain page focus are taken over; the open pop-up cycles its tabs.
    const shiftTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.isComposing || dialog || !ctx.stores.shiftTab.value.enabled) return
      const target = event.target instanceof Element ? event.target : undefined
      if (
        target?.closest('input, select, textarea, [role="dialog"], [role="menu"], [role="listbox"], [role="combobox"]')
      )
        return
      event.preventDefault()
      event.stopPropagation()
      openDialog()
    }
    document.addEventListener("keydown", shiftTab, true)
    onCleanup(() => document.removeEventListener("keydown", shiftTab, true))

    // The tree's pop-up, for drafts, Home and anywhere the left sidebar isn't showing it.
    // Sessions that want a look: waiting for you first, then running, then unread; newest first within each.
    const activeSessions = createMemo(() => {
      const needle = dialogQuery().trim().toLowerCase()
      const rank = (session: SessionRow) =>
        needsAttention(session.id) ? 0 : running(session.id) ? 1 : unread(session) ? 2 : 3
      return (sessions() ?? [])
        .filter((session) => rank(session) < 3)
        .filter(
          (session) =>
            !needle ||
            session.title.toLowerCase().includes(needle) ||
            basename(session.directory).toLowerCase().includes(needle),
        )
        .sort((a, b) => rank(a) - rank(b) || b.updated - a.updated)
    })

    const activeSessionIds = createMemo(() => activeSessions().map((session) => session.id))

    const ActiveList = (props: { onPick?: () => void }) => (
      <div class="wts">
        <div class="wts-search">
          <ui.TextInput
            type="search"
            label={ctx.t("search")}
            placeholder={ctx.t("search")}
            value={dialogQuery()}
            onInput={setDialogQuery}
          />
        </div>
        <Show when={activeSessionIds().length > 0} fallback={<div class="wts-status">{ctx.t("dialog.noActive")}</div>}>
          <div class="wts-list wts-active-list">
            <For each={activeSessionIds()}>{(id) => <SessionItem id={id} context hidePin onPick={props.onPick} />}</For>
          </div>
        </Show>
      </div>
    )

    // Most recent session activity first; folders without sessions follow alphabetically.
    const newFolders = createMemo(() => {
      const needle = dialogQuery().trim().toLowerCase()
      const latest = new Map<string, number>()
      for (const row of sessions() ?? [])
        latest.set(row.directory, Math.max(latest.get(row.directory) ?? 0, row.updated))
      return gitDirectories()
        .filter((directory) => !needle || folderMatches(directory, needle))
        .sort(
          (a, b) =>
            (latest.get(b) ?? 0) - (latest.get(a) ?? 0) ||
            basename(a).localeCompare(basename(b), undefined, {
              numeric: true,
              sensitivity: "base",
            }) ||
            a.localeCompare(b),
        )
    })

    // Opens the session, then the app's own model picker on it, so the list, favorites and variants are the user's.
    // The picker's command id isn't a stable API; if it ever stops existing, the session just opens without it.
    const MODEL_PICKER_COMMAND = "model.choose"
    const openModelPicker = (id: string) =>
      whenRouted(id, () => {
        const started = Date.now()
        const timer = setInterval(() => {
          if (ctx.commands.run(MODEL_PICKER_COMMAND) || Date.now() - started > 3000) clearInterval(timer)
        }, 100)
      })

    if (ctx.stores.settings.value.modelPicker) {
      ctx.stores.afterCreate.set({ do: "picker" })
      ctx.stores.settings.set({ modelPicker: false })
    }
    const aliases = createAliases(ctx, {
      data: () => server()?.data,
      list: () => ctx.stores.aliases.value.list,
      // The distinct models of the most recently active sessions, newest first.
      recent: () => {
        const seen = new Set<string>()
        return [...(sessions() ?? [])]
          .sort((a, b) => b.updated - a.updated)
          .flatMap((row) => {
            if (!row.model) return []
            const key = `${row.model.providerID}:${row.model.modelID}`
            if (seen.has(key)) return []
            seen.add(key)
            return [row.model]
          })
          .slice(0, RECENT_MODELS)
      },
      set: (list) => ctx.stores.aliases.set({ list }),
    })
    // With aliases to offer, picking a folder shows them in the pop-up before the session is created.
    const [aliasFolder, setAliasFolder] = createSignal<string>()
    const wantsAliasStep = () => ctx.stores.afterCreate.value.do === "alias" && ctx.stores.aliases.value.list.length > 0

    const startSession = async (directory: string) => {
      const id = await newSession(directory)
      if (!id) return
      if (ctx.stores.afterCreate.value.do !== "nothing") openModelPicker(id)
    }
    // `close` closes whatever the folder was picked from, when the session is created straight away.
    const pickFolder = (directory: string, close?: () => void) => {
      if (!wantsAliasStep()) {
        close?.()
        void startSession(directory)
        return
      }
      if (!dialog) openDialog()
      setAliasFolder(directory)
    }
    const finishWithAlias = async (directory: string, choice: AliasChoice) => {
      dialog?.close()
      const id = await newSession(directory)
      if (!id) return
      if (choice.type === "picker") openModelPicker(id)
      if (choice.type === "alias") whenRouted(id, () => aliases.apply(choice.alias))
    }

    const NewList = (props: { onPick?: () => void }) => (
      <div class="wts">
        <div class="wts-search">
          <ui.TextInput
            type="search"
            label={ctx.t("search")}
            placeholder={ctx.t("dialog.searchFolders")}
            value={dialogQuery()}
            onInput={setDialogQuery}
          />
        </div>
        <Show when={newFolders().length > 0} fallback={<div class="wts-status">{ctx.t("dialog.noFolders")}</div>}>
          <div class="wts-list wts-active-list">
            <For each={newFolders()}>
              {(directory) => (
                <button
                  type="button"
                  class="wts-row wts-new-row"
                  title={directory}
                  onClick={() => {
                    pickFolder(directory, props.onPick)
                  }}
                >
                  <ui.Icon name="folder" size="small" class="wts-folder-icon" />
                  <span class="wts-stack">
                    <ScrollingText text={basename(directory)} />
                    <Show when={ctx.stores.branchLine.value.shown && branch(directory)}>
                      {(current) => <ScrollingText text={current()} class="wts-subtext wts-branch" />}
                    </Show>
                  </span>
                  <ui.Icon name="plus" size="small" class="wts-new-plus" />
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>
    )

    // The user's open and draft pull requests in the GitHub repos behind the listed folders, through the `gh` CLI.
    const [prs, setPrs] = createSignal<PullRequests>()
    const [prsLoading, setPrsLoading] = createSignal(false)
    const [prsLoadedAt, setPrsLoadedAt] = createSignal(0)
    const loadPrs = async () => {
      const rpc = gitRpc()
      if (!rpc || prsLoading()) return
      setPrsLoading(true)
      try {
        setPrs((await rpc.githubPullRequests({ directories: gitDirectories() })) as PullRequests)
        setPrsLoadedAt(Date.now())
        scheduleBranchPrs(true)
      } catch (cause) {
        setPrs({ status: "error", message: String(cause), repos: [], folders: {}, prs: [] })
      } finally {
        setPrsLoading(false)
      }
    }
    const reviewLabel = (pr: PullRequest) =>
      pr.review === "APPROVED"
        ? ctx.t("prs.approved")
        : pr.review === "CHANGES_REQUESTED"
          ? ctx.t("prs.changes")
          : pr.review === "REVIEW_REQUIRED"
            ? ctx.t("prs.reviewRequired")
            : undefined
    const checksLabel = (pr: PullRequest) =>
      pr.checks === "SUCCESS"
        ? ctx.t("prs.checksPassed")
        : pr.checks === "FAILURE" || pr.checks === "ERROR"
          ? ctx.t("prs.checksFailed")
          : pr.checks
            ? ctx.t("prs.checksRunning")
            : undefined

    // Like Changes…, the PR opens in a new (or unused) session in its folder: the one checked out on the PR's branch,
    // else the repo's root folder. Without a local folder, it falls back to the open session.
    const openPr = async (pr: PullRequest) => {
      dialog?.close()
      const folders = prs()?.folders[pr.repo] ?? []
      const root = projects().find((project) => folders.includes(project.canonical))?.canonical
      const folder = folders.find((item) => gitStates()[item]?.branch === pr.branch) ?? root ?? folders[0]
      const sessionID = folder ? await newSession(folder) : ctx.sessions.current()?.id
      if (!sessionID) return
      setPrTarget(sessionID, { repo: pr.repo, number: pr.number })
      if (ctx.sessions.current()?.id !== sessionID) ctx.tabs.open({ server: SERVER, id: sessionID }, { focus: true })
      whenRouted(sessionID, () => {
        const session = ctx.sessions.current()
        if (session) ctx.layout.open(prPanel.panelKey, session)
      })
    }

    // Clicking a folder's PR icon opens the PR panel on the current session when it belongs to that folder,
    // otherwise starts (or reuses an empty) session in that folder.
    const openFolderPr = async (directory: string, pr: BranchPullRequest) => {
      const current = ctx.sessions.current()
      const sessionID = current?.directory === directory ? current.id : await newSession(directory)
      if (!sessionID) return
      setPrTarget(sessionID, { repo: pr.repo, number: pr.number })
      if (ctx.sessions.current()?.id !== sessionID) ctx.tabs.open({ server: SERVER, id: sessionID }, { focus: true })
      whenRouted(sessionID, () => {
        const session = ctx.sessions.current()
        if (session) ctx.layout.open(prPanel.panelKey, session)
      })
    }

    const PrList = () => {
      if (Date.now() - prsLoadedAt() > PRS_STALE_MS) void loadPrs()
      const timer = setInterval(() => {
        if (!document.hidden && document.hasFocus()) void loadPrs()
      }, PRS_REFRESH_MS)
      onCleanup(() => clearInterval(timer))
      const visible = createMemo(() => {
        const needle = dialogQuery().trim().toLowerCase()
        return (prs()?.prs ?? []).filter(
          (pr) => !needle || `${pr.repo} #${pr.number} ${pr.title} ${pr.branch}`.toLowerCase().includes(needle),
        )
      })
      const status = () => {
        const result = prs()
        if (!result) return ctx.t("loading")
        if (result.status === "missing") return ctx.t("prs.missing")
        if (result.status === "logged-out") return ctx.t("prs.loggedOut")
        if (result.status === "error") return ctx.t("prs.failed", { message: result.message?.split("\n")[0] ?? "" })
        if (result.repos.length === 0) return ctx.t("prs.noRepos")
        if (result.prs.length === 0) return ctx.t("prs.none")
        if (visible().length === 0) return ctx.t("prs.noMatch")
        return undefined
      }
      return (
        <div class="wts">
          <div class="wts-search">
            <ui.TextInput
              type="search"
              label={ctx.t("search")}
              placeholder={ctx.t("prs.search")}
              value={dialogQuery()}
              onInput={setDialogQuery}
            />
          </div>
          <div class="wts-pr-bar">
            <span class="wts-muted">
              {prs()?.repos.length ? ctx.plural("prs.repos", prs()?.repos.length ?? 0) : ""}
            </span>
            <span class="wts-spacer" />
            <ui.Tooltip value={ctx.t("prs.refresh")}>
              <ui.IconButton
                icon="refresh"
                size="small"
                variant="ghost-muted"
                busy={prsLoading()}
                label={ctx.t("prs.refresh")}
                onClick={() => void loadPrs()}
              />
            </ui.Tooltip>
          </div>
          <Show when={!status()} fallback={<div class="wts-status wts-pr-status">{status()}</div>}>
            <div class="wts-list wts-active-list">
              <For each={visible()}>
                {(pr) => (
                  <button
                    type="button"
                    class="wts-row wts-pr-row"
                    title={`${pr.repo} #${pr.number}`}
                    onClick={() => void openPr(pr)}
                  >
                    <span class="wts-stack">
                      <ScrollingText text={pr.title} ellipsis="end" />
                      <span class="wts-subtext wts-pr-line">
                        <span>
                          {pr.repo.split("/").pop()} #{pr.number}
                        </span>
                        <Show when={pr.draft}>
                          <span class="wts-pr-draft">{ctx.t("prs.draft")}</span>
                        </Show>
                        <Show when={reviewLabel(pr)}>
                          {(label) => (
                            <span class="wts-pr-review" data-review={pr.review}>
                              {label()}
                            </span>
                          )}
                        </Show>
                      </span>
                    </span>
                    <span class="wts-pr-meta">
                      <span class="wts-pr-count" title={ctx.plural("prs.comments", pr.comments)}>
                        <ui.Icon name="comment" size="small" />
                        {pr.comments}
                      </span>
                      <Show when={pr.unresolved}>
                        <span class="wts-pr-count wts-pr-open" title={ctx.plural("prs.unresolved", pr.unresolved)}>
                          {ctx.t("prs.open", { count: pr.unresolved })}
                        </span>
                      </Show>
                      <Show when={checksLabel(pr)}>
                        {(label) => <span class="wts-pr-checks" data-checks={pr.checks} title={label()} />}
                      </Show>
                    </span>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
      )
    }

    // The pop-up's keyboard shortcuts, listed in a tooltip on a small keyboard button rather than taking a row.
    const KeyHints = () => (
      <ui.Tooltip
        placement="bottom"
        value={
          <div class="wts-hints">
            <For
              each={
                aliasFolder()
                  ? ([
                      [["↑", "↓"], "hints.move"],
                      [["↵"], "hints.create"],
                      [["esc"], "hints.back"],
                    ] as const)
                  : ([
                      [["⇥"], "hints.tabs"],
                      [["↑", "↓"], "hints.move"],
                      [["↵"], "hints.open"],
                      [ctx.keybinds.keys("mod+f"), "hints.search"],
                      [["esc"], "hints.close"],
                    ] as const)
              }
            >
              {([keys, label]) => (
                <span class="wts-hint">
                  <ui.Keybind keys={keys} />
                  {ctx.t(label)}
                </span>
              )}
            </For>
          </div>
        }
      >
        <ui.IconButton icon={ctx.icons.keyboard} size="small" variant="ghost-muted" label={ctx.t("hints.title")} />
      </ui.Tooltip>
    )

    const DIALOG_TABS = ["all", "active", "new", "prs"] as const
    const [dialogTab, setDialogTab] = createSignal<(typeof DIALOG_TABS)[number]>("all")
    let dialog: { close(): void } | undefined
    const openDialog = () => {
      if (dialog) return dialog.close()
      const start = ctx.stores.popupTab.value.open
      if (start === "all") setDialogTab("all")
      if (start === "active")
        setDialogTab(
          (sessions() ?? []).some((row) => needsAttention(row.id) || running(row.id) || unread(row)) ? "active" : "all",
        )
      dialog = ctx.dialogs.open((handle) => {
        onCleanup(() => (dialog = undefined))
        // Tab and Shift+Tab switch between the pop-up's tabs instead of moving focus.
        onCleanup(() => setAliasFolder(undefined))
        const cycleTabs = (event: KeyboardEvent) => {
          if (event.key === "Escape" && aliasFolder()) {
            event.preventDefault()
            event.stopPropagation()
            setAliasFolder(undefined)
            return
          }
          if (aliasFolder()) return
          if (event.key !== "Tab" || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          const step = event.shiftKey ? DIALOG_TABS.length - 1 : 1
          setDialogTab(DIALOG_TABS[(DIALOG_TABS.indexOf(dialogTab()) + step) % DIALOG_TABS.length])
        }
        document.addEventListener("keydown", cycleTabs, true)
        onCleanup(() => document.removeEventListener("keydown", cycleTabs, true))

        // Up and Down move a highlight through the listed rows; Enter, or Space once a row is highlighted, acts like a
        // click on it. Typing in the search box drops the highlight so Space types again.
        let root: HTMLDivElement | undefined
        let highlighted: HTMLElement | undefined
        const highlight = (element: HTMLElement | undefined) => {
          highlighted?.removeAttribute("data-wts-highlight")
          highlighted = element
          element?.setAttribute("data-wts-highlight", "")
          element?.scrollIntoView({ block: "nearest" })
        }
        const rows = () =>
          [
            ...(root?.querySelectorAll<HTMLElement>(".wts-list .wts-row, .wts-list .wts-more .wts-more-button") ?? []),
          ].filter((element) => element.offsetParent !== null)
        const navigate = (event: KeyboardEvent) => {
          if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "f") {
            const search = root?.querySelector<HTMLInputElement>(".wts-search input")
            if (!search) return
            event.preventDefault()
            event.stopPropagation()
            search.focus()
            search.select()
            return
          }
          if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return
          if (highlighted && !highlighted.isConnected) highlighted = undefined
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            const list = rows()
            if (list.length === 0) return
            event.preventDefault()
            const index = highlighted ? list.indexOf(highlighted) : -1
            const step = event.key === "ArrowDown" ? 1 : -1
            const next = index === -1 ? (step === 1 ? 0 : list.length - 1) : (index + step + list.length) % list.length
            highlight(list[next])
            return
          }
          if (!highlighted) return
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            const target =
              highlighted instanceof HTMLButtonElement
                ? highlighted
                : highlighted.querySelector<HTMLElement>(".wts-worktree-toggle")
            target?.click()
          }
        }
        const typed = () => highlight(undefined)
        document.addEventListener("keydown", navigate, true)
        document.addEventListener("input", typed, true)
        onCleanup(() => {
          document.removeEventListener("keydown", navigate, true)
          document.removeEventListener("input", typed, true)
        })
        createEffect(() => {
          void dialogTab()
          void aliasFolder()
          highlight(undefined)
        })
        return (
          <ui.Dialog title={ctx.t("title")} size="fit">
            <SearchContext.Provider value={dialogSearch}>
              <div class="wts-dialog" ref={root}>
                <Show
                  when={aliasFolder()}
                  fallback={
                    <>
                      <div class="wts-tabs" role="tablist">
                        <For each={DIALOG_TABS}>
                          {(tab) => (
                            <button
                              type="button"
                              role="tab"
                              class="wts-tab"
                              aria-selected={dialogTab() === tab}
                              onClick={() => setDialogTab(tab)}
                            >
                              {ctx.t(`dialog.${tab}`)}
                              <Show when={tab === "active" && activeSessions().length > 0}>
                                <span class="wts-tab-count">{activeSessions().length}</span>
                              </Show>
                            </button>
                          )}
                        </For>
                        <span class="wts-tabs-end">
                          <KeyHints />
                        </span>
                      </div>
                      <Switch>
                        <Match when={dialogTab() === "all"}>
                          <Tree flat onPick={handle.close} />
                        </Match>
                        <Match when={dialogTab() === "active"}>
                          <ActiveList onPick={handle.close} />
                        </Match>
                        <Match when={dialogTab() === "new"}>
                          <NewList onPick={handle.close} />
                        </Match>
                        <Match when={dialogTab() === "prs"}>
                          <PrList />
                        </Match>
                      </Switch>
                    </>
                  }
                >
                  {(folder) => (
                    <aliases.Step
                      folder={basename(folder())}
                      onBack={() => setAliasFolder(undefined)}
                      onPick={(choice) => void finishWithAlias(folder(), choice)}
                      end={<KeyHints />}
                    />
                  )}
                </Show>
              </div>
            </SearchContext.Provider>
          </ui.Dialog>
        )
      })
    }

    ctx.add(Slot, { at: "window.bottom", render: () => <ContextMenu /> })

    ctx.add(SettingsPage, {
      id: "settings",
      title: ctx.t("settings.title"),
      icon: "sessions-stack",
      entries: [
        {
          id: "left-mode",
          title: ctx.t("settings.leftMode"),
          description: ctx.t("settings.leftModeDescription"),
          keywords: "left sidebar show hide replace session list loom",
        },
        {
          id: "popup-shortcut",
          title: ctx.t("settings.shortcut"),
          description: ctx.t("settings.shortcutDescription"),
          keywords: "sessions pop-up hotkey keybind cmd shift e loom",
        },
        {
          id: "popup-tab",
          title: ctx.t("settings.popupTab"),
          description: ctx.t("settings.popupTabDescription"),
          keywords: "sessions pop-up tab opens all active last loom",
        },
        {
          id: "shift-tab",
          title: ctx.t("settings.shiftTab"),
          description: ctx.t("settings.shiftTabDescription"),
          keywords: "shift tab hotkey keybind sessions pop-up loom",
        },
        {
          id: "background-fetch",
          title: ctx.t("settings.fetch"),
          description: ctx.t("settings.fetchDescription"),
          keywords: "git fetch background remote pull incoming ssh loom",
        },
        {
          id: "marquee",
          title: ctx.t("settings.marquee"),
          description: ctx.t("settings.marqueeDescription"),
          keywords: "scroll marquee long names tooltip hover animation loom",
        },
        {
          id: "layout",
          title: ctx.t("settings.layout"),
          description: ctx.t("settings.layoutDescription"),
          keywords: "session list flat folders grouped recent layout loom",
        },
        {
          id: "branch-line",
          title: ctx.t("settings.branchLine"),
          description: ctx.t("settings.branchLineDescription"),
          keywords: "git branch folder show hide loom",
        },
        {
          id: "git-line",
          title: ctx.t("settings.gitLine"),
          description: ctx.t("settings.gitLineDescription"),
          keywords: "git counts pull push changes ahead behind folder loom",
        },
        {
          id: "activity-time",
          title: ctx.t("settings.activityTime"),
          description: ctx.t("settings.activityTimeDescription"),
          keywords: "last activity time age updated timestamp sidebar show hide loom",
        },
        {
          id: "folder-size",
          title: ctx.t("settings.folderSize"),
          description: ctx.t("settings.folderSizeDescription"),
          keywords: "folder name font size text larger smaller sidebar loom",
        },
        {
          id: "folder-order",
          title: ctx.t("settings.folderOrder"),
          description: ctx.t("settings.folderOrderDescription"),
          keywords: "folder order sort alphabetical recent activity loom",
        },
        {
          id: "per-folder",
          title: ctx.t("settings.perFolder"),
          description: ctx.t("settings.perFolderDescription"),
          keywords: "sessions per folder show more count limit loom",
        },
        ...(ctx.desktop
          ? [
              {
                id: "open-in",
                title: ctx.t("settings.openIn"),
                description: ctx.t("settings.openInDescription"),
                keywords: "open in cursor vscode zed sublime editor terminal finder explorer folder loom",
              },
            ]
          : []),
        {
          id: "after-archive",
          title: ctx.t("settings.afterArchive"),
          description: ctx.t("settings.afterArchiveDescription"),
          keywords: "archive next previous stay session loom",
        },
        {
          id: "model-picker",
          title: ctx.t("settings.modelPicker"),
          description: ctx.t("settings.modelPickerDescription"),
          keywords: "model picker new session alias loom",
        },
        {
          id: "model-aliases",
          title: ctx.t("aliases.title"),
          description: ctx.t("aliases.description"),
          keywords: "model alias review coding reasoning variant loom",
        },
        {
          id: "hidden-folders",
          title: ctx.t("hidden.title"),
          description: ctx.t("hidden.description"),
          keywords: "hide show folder worktree loom",
        },
      ],
      render: () => (
        <ui.SettingsLayout title={ctx.t("settings.title")}>
          <ui.SettingsSection title={ctx.t("settings.sidebar")}>
            <ui.SettingsRow
              id="left-mode"
              title={ctx.t("settings.leftMode")}
              description={ctx.t("settings.leftModeDescription")}
            >
              <ui.Switch
                label={ctx.t("settings.leftMode")}
                hideLabel
                checked={ctx.stores.left.value.mode !== "off"}
                onChange={(on) => ctx.stores.left.set({ mode: on ? "replace" : "off" })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="marquee"
              title={ctx.t("settings.marquee")}
              description={ctx.t("settings.marqueeDescription")}
            >
              <ui.Switch
                label={ctx.t("settings.marquee")}
                hideLabel
                checked={ctx.stores.marquee.value.enabled}
                onChange={(enabled) => ctx.stores.marquee.set({ enabled })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="layout"
              title={ctx.t("settings.layout")}
              description={ctx.t("settings.layoutDescription")}
            >
              <ui.Select
                label={ctx.t("settings.layout")}
                options={(["folders", "sessions"] as const).map((value) => ({
                  value,
                  label: ctx.t(`settings.layout.${value}`),
                }))}
                value={ctx.stores.layout.value.by}
                onChange={(by) => ctx.stores.layout.set({ by })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="branch-line"
              title={ctx.t("settings.branchLine")}
              description={ctx.t("settings.branchLineDescription")}
            >
              <ui.Switch
                label={ctx.t("settings.branchLine")}
                hideLabel
                checked={ctx.stores.branchLine.value.shown}
                onChange={(shown) => ctx.stores.branchLine.set({ shown })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="git-line"
              title={ctx.t("settings.gitLine")}
              description={ctx.t("settings.gitLineDescription")}
            >
              <ui.Switch
                label={ctx.t("settings.gitLine")}
                hideLabel
                checked={ctx.stores.gitLine.value.shown}
                onChange={(shown) => ctx.stores.gitLine.set({ shown })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="activity-time"
              title={ctx.t("settings.activityTime")}
              description={ctx.t("settings.activityTimeDescription")}
            >
              <ui.Switch
                label={ctx.t("settings.activityTime")}
                hideLabel
                checked={ctx.stores.activityTime.value.shown}
                onChange={(shown) => ctx.stores.activityTime.set({ shown })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="folder-size"
              title={ctx.t("settings.folderSize")}
              description={ctx.t("settings.folderSizeDescription")}
            >
              <ui.Select
                label={ctx.t("settings.folderSize")}
                options={FOLDER_SIZES.map((px) => ({
                  value: String(px),
                  label: `${px}px`,
                }))}
                value={String(ctx.stores.folderSize.value.px)}
                onChange={(value) => ctx.stores.folderSize.set({ px: Number(value) })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="folder-order"
              title={ctx.t("settings.folderOrder")}
              description={ctx.t("settings.folderOrderDescription")}
            >
              <ui.Select
                label={ctx.t("settings.folderOrder")}
                options={(["name", "recent"] as const).map((value) => ({
                  value,
                  label: ctx.t(`settings.folderOrder.${value}`),
                }))}
                value={ctx.stores.folderOrder.value.by}
                onChange={(by) => ctx.stores.folderOrder.set({ by })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="per-folder"
              title={ctx.t("settings.perFolder")}
              description={ctx.t("settings.perFolderDescription")}
            >
              <ui.Select
                label={ctx.t("settings.perFolder")}
                options={(["3", "5", "10", "20"] as const).map((value) => ({ value, label: value }))}
                value={String(sessionStep())}
                onChange={(value) => {
                  setLimits(reconcile({}))
                  ctx.stores.perFolder.set({ count: Number(value) })
                }}
              />
            </ui.SettingsRow>
            <Show when={ctx.desktop}>
              <ui.SettingsRow
                id="open-in"
                title={ctx.t("settings.openIn")}
                description={ctx.t("settings.openInDescription")}
              >
                <ui.Select
                  label={ctx.t("settings.openIn")}
                  options={[
                    { value: "none", label: ctx.t("settings.openIn.none") },
                    ...availableOpenApps().map((app) => ({ value: app.id, label: app.label })),
                  ]}
                  value={ctx.stores.openIn.value.app}
                  onChange={(app) => ctx.stores.openIn.set({ app })}
                />
              </ui.SettingsRow>
            </Show>
          </ui.SettingsSection>
          <ui.SettingsSection title={ctx.t("settings.sessions")}>
            <ui.SettingsRow
              id="after-archive"
              title={ctx.t("settings.afterArchive")}
              description={ctx.t("settings.afterArchiveDescription")}
            >
              <ui.Select
                label={ctx.t("settings.afterArchive")}
                options={(["previous", "next", "stay"] as const).map((value) => ({
                  value,
                  label: ctx.t(`settings.afterArchive.${value}`),
                }))}
                value={ctx.stores.afterArchive.value.go}
                onChange={(go) => ctx.stores.afterArchive.set({ go })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="model-picker"
              title={ctx.t("settings.modelPicker")}
              description={ctx.t("settings.modelPickerDescription")}
            >
              <ui.Select
                label={ctx.t("settings.modelPicker")}
                options={(["nothing", "picker", "alias"] as const).map((value) => ({
                  value,
                  label: ctx.t(`settings.afterCreate.${value}`),
                }))}
                value={ctx.stores.afterCreate.value.do}
                onChange={(value) => ctx.stores.afterCreate.set({ do: value })}
              />
            </ui.SettingsRow>
          </ui.SettingsSection>
          <aliases.SettingsSection />
          <ui.SettingsSection title={ctx.t("settings.popup")}>
            <ui.SettingsRow
              id="popup-shortcut"
              title={ctx.t("settings.shortcut")}
              description={ctx.t("settings.shortcutDescription")}
            >
              <ui.Keybind keys={ctx.keybinds.keybind(`${ctx.id}.toggle`)} />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="popup-tab"
              title={ctx.t("settings.popupTab")}
              description={ctx.t("settings.popupTabDescription")}
            >
              <ui.Select
                label={ctx.t("settings.popupTab")}
                options={(["last", "all", "active"] as const).map((value) => ({
                  value,
                  label: ctx.t(`settings.popupTab.${value}`),
                }))}
                value={ctx.stores.popupTab.value.open}
                onChange={(open) => ctx.stores.popupTab.set({ open })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="shift-tab"
              title={ctx.t("settings.shiftTab")}
              description={ctx.t("settings.shiftTabDescription")}
            >
              <ui.Switch
                label={ctx.t("settings.shiftTab")}
                hideLabel
                checked={ctx.stores.shiftTab.value.enabled}
                onChange={(enabled) => ctx.stores.shiftTab.set({ enabled })}
              />
            </ui.SettingsRow>
          </ui.SettingsSection>
          <ui.SettingsSection title={ctx.t("settings.git")}>
            <ui.SettingsRow
              id="background-fetch"
              title={ctx.t("settings.fetch")}
              description={ctx.t("settings.fetchDescription")}
            >
              <ui.Select
                label={ctx.t("settings.fetch")}
                options={(["0", "1", "3", "10"] as const).map((value) => ({
                  value,
                  label: ctx.t(`settings.fetch.${value}`),
                }))}
                value={String(ctx.stores.fetch.value.minutes)}
                onChange={(value) => ctx.stores.fetch.set({ minutes: Number(value) })}
              />
            </ui.SettingsRow>
          </ui.SettingsSection>
          <ui.SettingsSection title={ctx.t("hidden.title")}>
            <Show
              when={hiddenFolders().length > 0}
              fallback={
                <ui.SettingsRow
                  id="hidden-folders"
                  title={ctx.t("hidden.empty")}
                  description={ctx.t("hidden.description")}
                />
              }
            >
              <For each={[...hiddenFolders()].sort((a, b) => basename(a).localeCompare(basename(b)))}>
                {(directory, index) => (
                  <ui.SettingsRow
                    id={index() === 0 ? "hidden-folders" : undefined}
                    title={basename(directory)}
                    description={directory}
                  >
                    <ui.Button size="small" variant="ghost" onClick={() => setHidden(directory, false)}>
                      {ctx.t("hidden.show")}
                    </ui.Button>
                  </ui.SettingsRow>
                )}
              </For>
            </Show>
          </ui.SettingsSection>
        </ui.SettingsLayout>
      ),
    })

    // Reported once per window; the built-in sidebar is already back by the time this runs.
    let sidebarErrorReported = false
    const reportSidebarError = (error: unknown) => {
      console.error("[opencode-loom] left sidebar failed", error)
      if (sidebarErrorReported) return
      sidebarErrorReported = true
      ctx.toast.show({
        variant: "error",
        title: ctx.t("left.failed"),
        description: ctx.t("left.failedDescription"),
      })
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
      run: () => ctx.layout.settings("settings"),
    }))

    ctx.add(Command, () => ({
      id: "left-sidebar",
      title: ctx.t(ctx.stores.left.value.mode === "off" ? "command.leftShow" : "command.leftHide"),
      group: ctx.t("title"),
      run: () => ctx.stores.left.set({ mode: ctx.stores.left.value.mode === "off" ? "replace" : "off" }),
    }))

    // Drafts and Home get a Sessions button; sessions and the Settings screen don't need one.
    ctx.add(TitlebarItem, (): TitlebarItem | undefined =>
      ctx.sessions.current() || ctx.router.path().startsWith("/settings")
        ? undefined
        : {
            id: "tree",
            label: ctx.t("title"),
            icon: "sessions-stack",
            run: openDialog,
          },
    )

    ctx.add(Command, () => ({
      id: "refresh",
      title: ctx.t("command.refresh"),
      group: ctx.t("title"),
      run: () => void load(),
    }))
  },
})
