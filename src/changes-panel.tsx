import { createEffect, createMemo, createSignal, For, onCleanup, Show, type JSX } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import type { RpcClient } from "@opencode/client"
import type { Context, IconName } from "@opencode/plugin/gui"
import { type Block, blocksOf, type DiffLine, parsePatch } from "./diff"
import { highlightLines, languageOf } from "./highlight"
import type { BranchCommits, ChangedFile, Changes, DiffMode, FileDiff, GitResult, Loom } from "./rpc"

type Rpc = RpcClient<typeof Loom>

const POLL_MS = 5_000
const MIN_TREE_WIDTH = 200
const MIN_DIFF_WIDTH = 320
const NARROW_WIDTH = 640
const MODES = ["unstaged", "staged", "all"] as const
type WorkMode = (typeof MODES)[number]
/** A commit view: every branch commit together, or one commit by id. */
type CommitView = "all" | string
const MODE_ICONS = { unstaged: "file-document", staged: "checklist", all: "sessions-stack" } as const
const EXPAND_STEP = 20
type FileBadge = { label: string; color: string }

const TEST_COLOR = "#e37933"

// Follows VS Code / Cursor's Seti palette, with orange for test files and dedicated colors for common configs/languages.
const EXTENSION_BADGES: Record<string, FileBadge> = {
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
  json5: { label: "{}", color: "#cbcb41" },
  md: { label: "M↓", color: "#519aba" },
  mdx: { label: "M↓", color: "#519aba" },
  html: { label: "<>", color: "#e37933" },
  htm: { label: "<>", color: "#e37933" },
  xml: { label: "<>", color: "#e37933" },
  css: { label: "#", color: "#519aba" },
  scss: { label: "#", color: "#f55385" },
  sass: { label: "#", color: "#f55385" },
  less: { label: "#", color: "#519aba" },
  svg: { label: "SV", color: "#a074c4" },
  png: { label: "IM", color: "#a074c4" },
  jpg: { label: "IM", color: "#a074c4" },
  jpeg: { label: "IM", color: "#a074c4" },
  gif: { label: "IM", color: "#a074c4" },
  webp: { label: "IM", color: "#a074c4" },
  ico: { label: "IM", color: "#a074c4" },
  yml: { label: "Y", color: "#a074c4" },
  yaml: { label: "Y", color: "#a074c4" },
  toml: { label: "CF", color: "#6d8086" },
  ini: { label: "CF", color: "#6d8086" },
  env: { label: "EN", color: "#cbcb41" },
  sh: { label: "$", color: "#8dc149" },
  bash: { label: "$", color: "#8dc149" },
  zsh: { label: "$", color: "#8dc149" },
  fish: { label: "$", color: "#8dc149" },
  sql: { label: "Q", color: "#f55385" },
  prisma: { label: "PR", color: "#519aba" },
  graphql: { label: "GQ", color: "#f55385" },
  gql: { label: "GQ", color: "#f55385" },
  tsp: { label: "TP", color: "#519aba" },
  py: { label: "PY", color: "#519aba" },
  go: { label: "GO", color: "#519aba" },
  rs: { label: "RS", color: "#e37933" },
  rb: { label: "RB", color: "#cc3e44" },
  java: { label: "JV", color: "#cc3e44" },
  kt: { label: "KT", color: "#e37933" },
  kts: { label: "KT", color: "#e37933" },
  swift: { label: "SW", color: "#e37933" },
  php: { label: "PH", color: "#a074c4" },
  c: { label: "C", color: "#519aba" },
  h: { label: "H", color: "#a074c4" },
  cpp: { label: "C+", color: "#519aba" },
  cc: { label: "C+", color: "#519aba" },
  cxx: { label: "C+", color: "#519aba" },
  hpp: { label: "H+", color: "#a074c4" },
  cs: { label: "C#", color: "#8dc149" },
  vue: { label: "VU", color: "#8dc149" },
  svelte: { label: "SV", color: "#cc3e44" },
  tf: { label: "TF", color: "#a074c4" },
  tfvars: { label: "TF", color: "#a074c4" },
  proto: { label: "PB", color: "#519aba" },
  dockerfile: { label: "DK", color: "#519aba" },
  lock: { label: "LK", color: "#6d8086" },
  lockb: { label: "LK", color: "#6d8086" },
}

const isTestFile = (name: string) =>
  /\.(test|spec)\.[cm]?[jt]sx?$/.test(name) ||
  /_test\.(go|py|rs)$/.test(name) ||
  /^test_.*\.py$/.test(name) ||
  /_spec\.rb$/.test(name) ||
  /(?:test|spec)\.(java|kt|swift)$/.test(name)

const badgeOf = (path: string): FileBadge => {
  const name = (path.split("/").pop() ?? path).toLowerCase()
  if (name === "dockerfile" || name.startsWith("dockerfile.")) return { label: "DK", color: "#519aba" }
  if (name === "makefile" || name === "gnumakefile") return { label: "MK", color: "#e37933" }
  if (name === "package.json") return { label: "{}", color: "#8dc149" }
  if (name === "package-lock.json" || name === "pnpm-lock.yaml" || name === "yarn.lock")
    return { label: "LK", color: "#6d8086" }
  if (name === "tsconfig.json" || (name.startsWith("tsconfig.") && name.endsWith(".json")))
    return { label: "{}", color: "#519aba" }
  if (name === ".gitignore" || name === ".gitattributes" || name === ".gitmodules")
    return { label: "G", color: "#6d8086" }
  if (name === ".env" || name.startsWith(".env.")) return { label: "EN", color: "#cbcb41" }
  if (name === "license" || name.startsWith("license.") || name === "copying") return { label: "LC", color: "#cbcb41" }

  const ext = name.includes(".") ? (name.split(".").pop() ?? "") : ""
  const base = EXTENSION_BADGES[ext] ?? { label: "·", color: "currentColor" }
  if (isTestFile(name)) return { label: base.label, color: TEST_COLOR }
  if (/\.stories\.[cm]?[jt]sx?$/.test(name)) return { label: base.label, color: "#f55385" }
  return base
}

const basename = (path: string) => path.split("/").pop() ?? path

type TreeNode = { name: string; path: string; dirs: TreeNode[]; files: ChangedFile[] }

function buildTree(files: readonly ChangedFile[]): TreeNode {
  const root: TreeNode = { name: "", path: "", dirs: [], files: [] }
  for (const file of files) {
    const parts = file.path.split("/")
    let node = root
    for (const part of parts.slice(0, -1)) {
      const path = node.path ? `${node.path}/${part}` : part
      let child = node.dirs.find((dir) => dir.name === part)
      if (!child) {
        child = { name: part, path, dirs: [], files: [] }
        node.dirs.push(child)
      }
      node = child
    }
    node.files.push(file)
  }
  // Folders with a single subfolder and no files read as one row, like "legacy / src / gen".
  const compress = (node: TreeNode): TreeNode => {
    let current = node
    while (current !== root && current.files.length === 0 && current.dirs.length === 1) {
      const child = current.dirs[0]
      current = { name: `${current.name} / ${child.name}`, path: child.path, dirs: child.dirs, files: child.files }
    }
    const sort = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
    return {
      ...current,
      dirs: current.dirs.map(compress).sort(sort),
      files: [...current.files].sort((a, b) => basename(a.path).localeCompare(basename(b.path))),
    }
  }
  return compress(root)
}

const filesUnder = (node: TreeNode): ChangedFile[] => [...node.files, ...node.dirs.flatMap(filesUnder)]

const pathsOf = (node: TreeNode) =>
  filesUnder(node)
    .map((file) => file.path)
    .join("\n")

type StageState = "none" | "partial" | "all"
const stageStateOf = (files: readonly ChangedFile[]): StageState => {
  if (files.length === 0) return "none"
  const staged = files.filter((file) => file.staged && !file.unstaged).length
  const touched = files.filter((file) => file.staged).length
  if (staged === files.length) return "all"
  return touched > 0 ? "partial" : "none"
}

// Files in a commit range carry their change in the staged fields, so "range" reads like "staged".
const inMode = (file: ChangedFile, mode: DiffMode) =>
  mode === "unstaged" ? !!file.unstaged : mode === "staged" || mode === "range" ? !!file.staged : true

const countsIn = (file: ChangedFile, mode: DiffMode) =>
  mode === "unstaged"
    ? { added: file.unstagedAdded, deleted: file.unstagedDeleted }
    : mode === "staged" || mode === "range"
      ? { added: file.stagedAdded, deleted: file.stagedDeleted }
      : { added: file.stagedAdded + file.unstagedAdded, deleted: file.stagedDeleted + file.unstagedDeleted }

const statusOf = (file: ChangedFile, mode: DiffMode) => {
  const letter =
    mode === "staged" || mode === "range"
      ? file.staged
      : mode === "unstaged"
        ? file.unstaged
        : (file.unstaged ?? file.staged)
  return letter === "?" ? "A" : (letter ?? "M")
}

function Checkbox(props: { state: StageState; label: string; onToggle: () => void }) {
  let input!: HTMLInputElement
  createEffect(() => {
    input.indeterminate = props.state === "partial"
  })
  return (
    <input
      ref={input}
      type="checkbox"
      class="wcp-check"
      aria-label={props.label}
      checked={props.state === "all"}
      onClick={(event) => {
        event.stopPropagation()
        event.preventDefault()
        props.onToggle()
      }}
    />
  )
}

export type ChangesPanelDeps = {
  rpc: () => Rpc | undefined
  switchBranch: (directory: string) => void
  /** Refreshes the sidebar's git numbers after a change. */
  changed: () => void
  icons: { expand: IconName; collapse: IconName; commit: IconName }
  /** Whether the file list is shown and its width; saved across restarts. Width 0 means the default. */
  fileList: {
    shown: () => boolean
    set: (shown: boolean) => void
    width: () => number
    setWidth: (width: number) => void
  }
}

export function createChangesPanel(ctx: Context, deps: ChangesPanelDeps) {
  const ui = ctx.ui
  const panelKey = `${ctx.id}:changes`

  function View(props: { sessionID: string; directory: string }): JSX.Element {
    const [expanded, setExpanded] = createSignal(false)
    let restoreWidth: number | undefined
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
    // Hides the conversation through the app's markup (see changes.css); without that markup, widens the panel instead.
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
    // Never leave the conversation hidden after switching sessions, switching side-panel tabs, or closing the panel.
    createEffect(() => {
      if (!visible()) collapse()
    })
    onCleanup(collapse)

    const [workMode, setWorkMode] = createSignal<WorkMode>("unstaged")
    const [commitView, setCommitView] = createSignal<CommitView>()
    const mode = (): DiffMode => (commitView() ? "range" : workMode())
    const [commits, setCommits] = createSignal<BranchCommits>()
    const [rangeFiles, setRangeFiles] = createStore<{ key?: string; files: ChangedFile[] }>({ files: [] })
    // The commits a commit view compares; undefined until the commit list has loaded.
    const range = createMemo(
      () => {
        const view = commitView()
        const list = commits()
        if (!view || !list?.from || !list.head) return undefined
        return view === "all" ? { from: list.from, to: list.head } : { from: `${view}^`, to: view }
      },
      undefined,
      { equals: (a, b) => a?.from === b?.from && a?.to === b?.to },
    )
    // Refreshes are reconciled by path, so unchanged files keep their rows and loaded diffs instead of re-rendering.
    const [changes, setChanges] = createStore<{ loaded: boolean; branch?: string; files: ChangedFile[] }>({
      loaded: false,
      files: [],
    })
    const [error, setError] = createSignal<string>()
    const [selected, setSelected] = createSignal<string>()
    type LineSelection = { path: string; anchor: number; focus: number; lines: readonly DiffLine[] }
    const [lineSelection, setLineSelection] = createSignal<LineSelection>()
    let draggingPath: string | undefined
    const stopDrag = () => {
      draggingPath = undefined
    }
    window.addEventListener("pointerup", stopDrag)
    window.addEventListener("pointercancel", stopDrag)
    onCleanup(() => {
      window.removeEventListener("pointerup", stopDrag)
      window.removeEventListener("pointercancel", stopDrag)
    })
    const lineRangeOf = (sel: LineSelection) => {
      const from = Math.min(sel.anchor, sel.focus)
      const to = Math.max(sel.anchor, sel.focus)
      const picked = sel.lines.slice(from, to + 1)
      const numOf = (line: DiffLine | undefined) => (line ? (line.kind === "del" ? line.old : line.new) : undefined)
      const start = numOf(picked[0])
      const end = numOf(picked[picked.length - 1])
      const label =
        start !== undefined && end !== undefined
          ? start === end
            ? `L${start}`
            : `L${start}–${end}`
          : `${picked.length}L`
      return { from, to, picked, label }
    }
    const selectionFor = (path: string) => {
      const sel = lineSelection()
      return sel && sel.path === path ? sel : undefined
    }
    let panelRef: HTMLDivElement | undefined
    const startLineSelect = (path: string, index: number, all: readonly DiffLine[], shift: boolean) => {
      window.getSelection()?.removeAllRanges()
      panelRef?.focus({ preventScroll: true })
      const current = selectionFor(path)
      if (shift && current) {
        setLineSelection({ ...current, focus: index, lines: all })
        return
      }
      if (!shift && current && current.anchor === index && current.focus === index) {
        setLineSelection(undefined)
        return
      }
      draggingPath = path
      setLineSelection({ path, anchor: index, focus: index, lines: all })
    }
    const extendLineSelect = (path: string, index: number, all: readonly DiffLine[]) => {
      if (draggingPath !== path) return
      const current = selectionFor(path)
      if (!current || current.focus === index) return
      setLineSelection({ ...current, focus: index, lines: all })
    }
    const clearLineSelection = (path?: string) =>
      setLineSelection((current) => (!current || (path && current.path !== path) ? current : undefined))
    createEffect(() => {
      void props.directory
      void workMode()
      void commitView()
      setLineSelection(undefined)
    })
    const [query, setQuery] = createSignal("")
    const [folded, setFolded] = createStore<Record<string, boolean>>({})
    const [busy, setBusy] = createSignal(false)

    let generation = 0
    const load = async () => {
      const rpc = deps.rpc()
      if (!rpc) return
      const current = ++generation
      try {
        const result = (await rpc.gitChanges({ directory: props.directory })) as Changes
        if (current !== generation) return
        setChanges("files", reconcile(result.files, { key: "path" }))
        setChanges({ loaded: true, branch: result.branch })
        setError(undefined)
      } catch (cause) {
        if (current === generation) setError(cause instanceof Error ? cause.message : String(cause))
      }
      if (commitView()) void loadCommits()
    }

    let commitsGeneration = 0
    const loadCommits = async () => {
      const rpc = deps.rpc()
      if (!rpc) return
      const current = ++commitsGeneration
      const result = (await rpc.gitCommits({ directory: props.directory }).catch(() => undefined)) as
        BranchCommits | undefined
      if (current !== commitsGeneration || !result) return
      setCommits(result)
      // A commit that left the branch (amend, rebase) falls back to all commits, and no commits to the working copy.
      const view = commitView()
      if (view && view !== "all" && !result.commits.some((entry) => entry.sha === view)) setCommitView("all")
      if (commitView() && result.commits.length === 0) setCommitView(undefined)
    }

    // A commit range's files only change when the range does, so they load once per range.
    createEffect(() => {
      const target = range()
      const rpc = deps.rpc()
      if (!target || !rpc) return
      const key = `${props.directory}\n${target.from}\n${target.to}`
      if (rangeFiles.key === key) return
      let cancelled = false
      onCleanup(() => (cancelled = true))
      rpc
        .gitRangeFiles({ directory: props.directory, ...target })
        .then((result) => {
          if (cancelled) return
          setRangeFiles("files", reconcile((result as { files: ChangedFile[] }).files, { key: "path" }))
          setRangeFiles("key", key)
        })
        .catch((cause: unknown) => !cancelled && setError(cause instanceof Error ? cause.message : String(cause)))
    })
    const rangeLoaded = () => {
      const target = range()
      return !!target && rangeFiles.key === `${props.directory}\n${target.from}\n${target.to}`
    }

    createEffect(() => {
      void props.directory
      setChanges({ loaded: false, branch: undefined, files: [] })
      setCommits(undefined)
      setCommitView(undefined)
      setSelected(undefined)
      void load()
      void loadCommits()
    })
    const poll = setInterval(() => {
      if (!document.hidden && visible()) void load()
    }, POLL_MS)
    onCleanup(() => clearInterval(poll))
    createEffect(() => {
      const rpc = deps.rpc()
      if (!rpc) return
      onCleanup(
        rpc.events.on("changed", (event) => {
          if (event.data.directory === props.directory) void load()
        }),
      )
    })

    const files = () => (commitView() ? rangeFiles.files : changes.files)
    const visibleFiles = createMemo(() => {
      const currentMode = mode()
      const needle = query().trim().toLowerCase()
      return files().filter(
        (file) => inMode(file, currentMode) && (!needle || file.path.toLowerCase().includes(needle)),
      )
    })
    // Rebuilt only when the set of listed paths changes; counts and staging update in place.
    const tree = createMemo(() => buildTree(visibleFiles()), undefined, {
      equals: (previous, next) => pathsOf(previous) === pathsOf(next),
    })
    const totals = (target: WorkMode) =>
      changes.files
        .filter((file) => inMode(file, target))
        .reduce(
          (sum, file) => {
            const counts = countsIn(file, target)
            return { added: sum.added + counts.added, deleted: sum.deleted + counts.deleted }
          },
          { added: 0, deleted: 0 },
        )

    const listed = createMemo(() => filesUnder(tree()))
    const [collapsedFiles, setCollapsedFiles] = createStore<Record<string, boolean>>({})
    // Below NARROW_WIDTH the file list is dropped so the diffs keep the full width.
    const [narrow, setNarrow] = createSignal(false)
    const observeWidth = (element: HTMLElement) => {
      const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < NARROW_WIDTH))
      observer.observe(element)
      onCleanup(() => observer.disconnect())
    }
    const treeShown = () => deps.fileList.shown() && !narrow()
    const filesToggleLabel = () =>
      narrow() ? "changes.filesTooNarrow" : deps.fileList.shown() ? "changes.hideFiles" : "changes.showFiles"

    const allCollapsed = () => listed().length > 0 && listed().every((file) => collapsedFiles[file.path])
    const toggleAll = () => {
      const collapse = !allCollapsed()
      setCollapsedFiles(Object.fromEntries(listed().map((file) => [file.path, collapse])))
    }
    const [scroller, setScroller] = createSignal<HTMLElement>()
    const sections = new Map<string, HTMLElement>()

    // Picking a file in the tree scrolls its diff into view, expanding it first when it was collapsed.
    const reveal = (path: string) => {
      setSelected(path)
      setCollapsedFiles(path, false)
      queueMicrotask(() => {
        const section = sections.get(path)
        const container = scroller()
        if (!section || !container) return
        container.scrollTo({ top: section.offsetTop, behavior: "smooth" })
      })
    }

    const run = async (action: () => Promise<GitResult> | undefined) => {
      setBusy(true)
      try {
        const result = await action()
        if (result && !result.ok)
          ctx.toast.show({ variant: "error", title: ctx.t("changes.failed"), description: result.output })
      } catch (cause) {
        ctx.toast.show({ variant: "error", title: ctx.t("changes.failed"), description: String(cause) })
      } finally {
        setBusy(false)
        await load()
        deps.changed()
      }
    }

    const toggle = (group: readonly ChangedFile[]) => {
      const rpc = deps.rpc()
      if (!rpc || group.length === 0 || commitView()) return
      const paths = group.map((file) => file.path)
      void run(() =>
        stageStateOf(group) === "all"
          ? (rpc.gitUnstage({ directory: props.directory, paths }) as Promise<GitResult>)
          : (rpc.gitStage({ directory: props.directory, paths }) as Promise<GitResult>),
      )
    }

    // Discarding only touches unstaged changes, so it's offered in the views that show them.
    const canRevert = (group: readonly ChangedFile[]) =>
      !commitView() && workMode() !== "staged" && group.some((file) => file.unstaged)

    const revert = async (group: readonly ChangedFile[]) => {
      const rpc = deps.rpc()
      const targets = group.filter((file) => file.unstaged)
      if (!rpc || targets.length === 0) return
      const untracked = targets.filter((file) => file.unstaged === "?").map((file) => file.path)
      const tracked = targets.filter((file) => file.unstaged !== "?").map((file) => file.path)
      const ok = await ctx.dialogs.confirm({
        title:
          targets.length === 1
            ? ctx.t("changes.revertOne", { file: basename(targets[0].path) })
            : ctx.t("changes.revertMany", { count: targets.length }),
        description: ctx.t(untracked.length ? "changes.revertUntracked" : "changes.revertDescription"),
        confirm: ctx.t("changes.revert"),
        danger: true,
      })
      if (!ok) return
      void run(() => rpc.gitRevert({ directory: props.directory, tracked, untracked }) as Promise<GitResult>)
    }

    // Dragging the file list's left edge resizes it; the diff column always keeps at least MIN_DIFF_WIDTH.
    const startResize = (event: PointerEvent) => {
      const handle = event.currentTarget as HTMLElement
      const aside = handle.parentElement
      const body = aside?.parentElement
      if (!aside || !body) return
      event.preventDefault()
      handle.setPointerCapture(event.pointerId)
      const startX = event.clientX
      const startWidth = aside.getBoundingClientRect().width
      const max = Math.max(MIN_TREE_WIDTH, body.getBoundingClientRect().width - MIN_DIFF_WIDTH)
      const move = (next: PointerEvent) =>
        deps.fileList.setWidth(Math.round(Math.min(max, Math.max(MIN_TREE_WIDTH, startWidth + startX - next.clientX))))
      const stop = () => {
        handle.removeEventListener("pointermove", move)
        handle.removeEventListener("pointerup", stop)
        handle.removeEventListener("pointercancel", stop)
      }
      handle.addEventListener("pointermove", move)
      handle.addEventListener("pointerup", stop)
      handle.addEventListener("pointercancel", stop)
    }

    const [menuOpen, setMenuOpen] = createSignal(false)
    const [commitsOpen, setCommitsOpen] = createSignal(false)
    createEffect(() => {
      if (!menuOpen()) setCommitsOpen(false)
      else void loadCommits()
    })
    const closeMenu = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".wcp-mode")) setMenuOpen(false)
    }
    let lastCopyAt = 0
    const copySelectedLines = (clipboard?: DataTransfer | null) => {
      if (!visible()) return false
      const sel = lineSelection()
      if (!sel) return false
      const active = document.activeElement
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return false
      }
      if (window.getSelection()?.toString()) return false
      const now = Date.now()
      if (now - lastCopyAt < 150) return true
      lastCopyAt = now
      const { picked, label } = lineRangeOf(sel)
      const text = picked.map((line) => line.text).join("\n")
      clipboard?.setData("text/plain", text)
      void ctx.system
        .copy(text)
        .then(() => ctx.toast.show({ title: ctx.t("changes.copiedRange", { range: label }) }))
        .catch(() => {})
      return true
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false)
        setLineSelection(undefined)
        return
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "c") return
      if (!copySelectedLines()) return
      event.preventDefault()
      event.stopPropagation()
    }
    const onCopy = (event: ClipboardEvent) => {
      if (!copySelectedLines(event.clipboardData)) return
      event.preventDefault()
    }
    document.addEventListener("pointerdown", closeMenu, true)
    document.addEventListener("keydown", onKeyDown, true)
    document.addEventListener("copy", onCopy, true)
    onCleanup(() => {
      document.removeEventListener("pointerdown", closeMenu, true)
      document.removeEventListener("keydown", onKeyDown, true)
      document.removeEventListener("copy", onCopy, true)
    })

    const Label = (labelProps: { icon: IconName; name: string; added: number; deleted: number }) => (
      <>
        <ui.Icon name={labelProps.icon} size="small" class="wcp-mode-icon" />
        <span class="wcp-mode-name">{labelProps.name}</span>
        <Show when={labelProps.added}>
          <span class="wcp-added">+{labelProps.added}</span>
        </Show>
        <Show when={labelProps.deleted}>
          <span class="wcp-deleted">−{labelProps.deleted}</span>
        </Show>
      </>
    )
    const ModeLabel = (labelProps: { value: WorkMode }) => (
      <Label
        icon={MODE_ICONS[labelProps.value]}
        name={ctx.t(`changes.mode.${labelProps.value}`)}
        added={totals(labelProps.value).added}
        deleted={totals(labelProps.value).deleted}
      />
    )
    const commitOf = (sha: string) => commits()?.commits.find((entry) => entry.sha === sha)
    const viewedCommit = () => {
      const view = commitView()
      return view && view !== "all" ? commitOf(view) : undefined
    }
    const CurrentLabel = () => (
      <Show when={commitView()} fallback={<ModeLabel value={workMode()} />}>
        <Label
          icon={deps.icons.commit}
          name={viewedCommit()?.subject ?? ctx.t("changes.allCommits")}
          added={viewedCommit()?.added ?? commits()?.added ?? 0}
          deleted={viewedCommit()?.deleted ?? commits()?.deleted ?? 0}
        />
      </Show>
    )
    const pickCommit = (view: CommitView) => {
      setCommitView(view)
      setMenuOpen(false)
    }

    const [copiedPath, setCopiedPath] = createSignal<string>()
    let copyTimer: ReturnType<typeof setTimeout> | undefined
    onCleanup(() => clearTimeout(copyTimer))
    const copyPath = async (path: string) => {
      try {
        await ctx.system.copy(path)
        setCopiedPath(path)
        clearTimeout(copyTimer)
        copyTimer = setTimeout(() => setCopiedPath((current) => (current === path ? undefined : current)), 1500)
      } catch {
        // Ignore clipboard errors if the window lost focus.
      }
    }

    const composer = () => ctx.screen.current()?.composer
    const canExplain = () => !!composer()?.delivery() && !!composer()?.quotable()
    const explainScope = (file: ChangedFile) => {
      const currentRange = range()
      if (currentRange) {
        const commit = viewedCommit()
        const label = commit ? `Commit ${commit.sha.slice(0, 8)} (${commit.subject})` : "Branch commits"
        return `${label} · ${file.path} (git diff ${currentRange.from}..${currentRange.to} -- ${file.path})`
      }
      const currentMode = workMode()
      if (currentMode === "staged") return `Staged changes · ${file.path} (git diff --cached -- ${file.path})`
      if (currentMode === "all") return `Uncommitted changes · ${file.path} (git diff HEAD -- ${file.path})`
      return file.unstaged === "?"
        ? `New untracked file · ${file.path}`
        : `Unstaged changes · ${file.path} (git diff -- ${file.path})`
    }
    const explain = (file: ChangedFile) => {
      const target = composer()
      if (!target) return
      collapse()
      const sel = selectionFor(file.path)
      const commentID = `${ctx.id}:explain-${Date.now()}`
      if (sel) {
        const { picked, label } = lineRangeOf(sel)
        const snippet = picked
          .map((line) => {
            const num = line.kind === "del" ? line.old : line.new
            const mark = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "
            return `${num ?? ""} ${mark}${line.text}`
          })
          .join("\n")
        target.attach({
          type: "quote",
          commentID,
          text: `${explainScope(file)} (${label})\n\n\`\`\`diff\n${snippet}\n\`\`\``,
          comment: ctx.t("changes.explainLinesPrompt"),
          source: { label: `${basename(file.path)}:${label}`, icon: "file-document", subject: `${file.path}:${label}` },
        })
        setLineSelection(undefined)
      } else {
        target.attach({
          type: "quote",
          commentID,
          text: explainScope(file),
          comment: ctx.t("changes.explainPrompt"),
          source: { label: basename(file.path), icon: "file-document", subject: file.path },
        })
      }
      target.send(commentID)
    }

    function TreeRows(rowProps: { node: TreeNode; depth: number }) {
      return (
        <>
          <For each={rowProps.node.dirs}>
            {(dir) => {
              const group = () => filesUnder(dir)
              return (
                <>
                  <div
                    class="wcp-row wcp-dir"
                    style={{ "padding-left": `${8 + rowProps.depth * 12}px` }}
                    onClick={() => setFolded(dir.path, !folded[dir.path])}
                  >
                    <ui.Icon
                      name={folded[dir.path] ? "chevron-right" : "chevron-down"}
                      size="small"
                      class="wcp-chevron"
                    />
                    <Show when={!commitView()}>
                      <Checkbox state={stageStateOf(group())} label={dir.path} onToggle={() => toggle(group())} />
                    </Show>
                    <span class="wcp-name">{dir.name}</span>
                    <span class="wcp-spacer" />
                    <Show when={canRevert(group())}>
                      <span class="wcp-row-revert" onClick={(event) => event.stopPropagation()}>
                        <ui.Tooltip value={ctx.t("changes.revertFolder")}>
                          <ui.IconButton
                            icon="arrow-undo-down"
                            size="small"
                            variant="ghost-muted"
                            label={ctx.t("changes.revertFolder")}
                            onClick={() => void revert(group())}
                          />
                        </ui.Tooltip>
                      </span>
                    </Show>
                  </div>
                  <Show when={!folded[dir.path]}>
                    <TreeRows node={dir} depth={rowProps.depth + 1} />
                  </Show>
                </>
              )
            }}
          </For>
          <For each={rowProps.node.files}>
            {(file) => {
              const badge = badgeOf(file.path)
              const counts = () => countsIn(file, mode())
              return (
                <div
                  class="wcp-row wcp-file"
                  classList={{ "wcp-selected": selected() === file.path }}
                  style={{ "padding-left": `${8 + rowProps.depth * 12 + 14}px` }}
                  title={file.path}
                  onClick={() => reveal(file.path)}
                >
                  <Show when={!commitView()}>
                    <Checkbox state={stageStateOf([file])} label={file.path} onToggle={() => toggle([file])} />
                  </Show>
                  <span class="wcp-badge" style={{ color: badge.color }}>
                    {badge.label}
                  </span>
                  <span class="wcp-name">{basename(file.path)}</span>
                  <span class="wcp-spacer" />
                  <span class="wcp-meta">
                    <Show when={counts().added}>
                      <span class="wcp-added">+{counts().added}</span>
                    </Show>
                    <Show when={counts().deleted}>
                      <span class="wcp-deleted">−{counts().deleted}</span>
                    </Show>
                    <span class="wcp-status" data-status={statusOf(file, mode())} />
                  </span>
                  <Show when={file.unstaged && workMode() !== "staged" && !commitView()}>
                    <span class="wcp-row-revert" onClick={(event) => event.stopPropagation()}>
                      <ui.Tooltip value={ctx.t("changes.revert")}>
                        <ui.IconButton
                          icon="arrow-undo-down"
                          size="small"
                          variant="ghost-muted"
                          label={ctx.t("changes.revert")}
                          onClick={() => void revert([file])}
                        />
                      </ui.Tooltip>
                    </span>
                  </Show>
                </div>
              )
            }}
          </For>
        </>
      )
    }

    return (
      <div
        ref={(el) => {
          panelRef = el
          observeWidth(el)
        }}
        tabIndex={-1}
        class="wcp"
        classList={{ "wcp-busy": busy() }}
        data-expanded={expanded() && visible() ? "" : undefined}
      >
        <div class="wcp-bar">
          <div class="wcp-mode">
            <button
              type="button"
              class="wcp-mode-button"
              aria-label={ctx.t("changes.modeLabel")}
              aria-expanded={menuOpen()}
              onClick={() => setMenuOpen(!menuOpen())}
            >
              <CurrentLabel />
              <ui.Icon name="chevron-down" size="small" class="wcp-chevron" />
            </button>
            <Show when={menuOpen()}>
              <div class="wcp-mode-menu" role="menu">
                <For each={MODES}>
                  {(value) => (
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={!commitView() && workMode() === value}
                      class="wcp-mode-option"
                      onPointerEnter={() => setCommitsOpen(false)}
                      onClick={() => {
                        setWorkMode(value)
                        setCommitView(undefined)
                        setMenuOpen(false)
                      }}
                    >
                      <ModeLabel value={value} />
                      <span class="wcp-spacer" />
                      <Show when={!commitView() && workMode() === value}>
                        <ui.Icon name="check-small" size="small" />
                      </Show>
                    </button>
                  )}
                </For>
                <div class="wcp-commits-item">
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={commitsOpen()}
                    class="wcp-mode-option"
                    classList={{ "wcp-open": commitsOpen() }}
                    onPointerEnter={() => setCommitsOpen(true)}
                    onClick={() => setCommitsOpen(!commitsOpen())}
                  >
                    <ui.Icon name={deps.icons.commit} size="small" class="wcp-mode-icon" />
                    <span class="wcp-mode-name">{ctx.t("changes.commits")}</span>
                    <span class="wcp-spacer" />
                    <Show when={commitView()}>
                      <ui.Icon name="check-small" size="small" />
                    </Show>
                    <ui.Icon name="chevron-right" size="small" class="wcp-chevron" />
                  </button>
                  <Show when={commitsOpen()}>
                    <div class="wcp-mode-menu wcp-submenu" role="menu">
                      <Show
                        when={(commits()?.commits.length ?? 0) > 0}
                        fallback={
                          <div class="wcp-menu-note">
                            {commits()?.base
                              ? ctx.t("changes.noCommits", { base: commits()?.base ?? "" })
                              : ctx.t("changes.noBase")}
                          </div>
                        }
                      >
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={commitView() === "all"}
                          class="wcp-mode-option"
                          onClick={() => pickCommit("all")}
                        >
                          <span class="wcp-mode-name">{ctx.t("changes.allCommits")}</span>
                          <span class="wcp-added">+{commits()?.added ?? 0}</span>
                          <span class="wcp-deleted">−{commits()?.deleted ?? 0}</span>
                          <span class="wcp-spacer" />
                          <Show when={commitView() === "all"}>
                            <ui.Icon name="check-small" size="small" />
                          </Show>
                        </button>
                        <For each={commits()?.commits ?? []}>
                          {(entry) => (
                            <button
                              type="button"
                              role="menuitemradio"
                              aria-checked={commitView() === entry.sha}
                              class="wcp-mode-option"
                              title={`${entry.sha.slice(0, 10)} ${entry.subject}`}
                              onClick={() => pickCommit(entry.sha)}
                            >
                              <span class="wcp-mode-name wcp-subject">{entry.subject}</span>
                              <Show when={entry.added}>
                                <span class="wcp-added">+{entry.added}</span>
                              </Show>
                              <Show when={entry.deleted}>
                                <span class="wcp-deleted">−{entry.deleted}</span>
                              </Show>
                              <span class="wcp-spacer" />
                              <Show when={commitView() === entry.sha}>
                                <ui.Icon name="check-small" size="small" />
                              </Show>
                            </button>
                          )}
                        </For>
                      </Show>
                    </div>
                  </Show>
                </div>
              </div>
            </Show>
          </div>
          <Show when={changes.branch}>
            {(name) => (
              <ui.Button
                variant="ghost"
                size="small"
                onClick={() => deps.switchBranch(props.directory)}
                class="wcp-branch"
              >
                {name()}
                <ui.Icon name="chevron-down" size="small" />
              </ui.Button>
            )}
          </Show>
          <span class="wcp-spacer" />
          <Show when={!commitView() && workMode() !== "staged"}>
            <ui.Tooltip value={ctx.t("changes.revertAll")}>
              <ui.IconButton
                icon="arrow-undo-down"
                size="small"
                variant="ghost-muted"
                disabled={!canRevert(listed())}
                label={ctx.t("changes.revertAll")}
                onClick={() => void revert(listed())}
              />
            </ui.Tooltip>
          </Show>
          <ui.Tooltip value={ctx.t(allCollapsed() ? "changes.expandAll" : "changes.collapseAll")}>
            <ui.IconButton
              icon={allCollapsed() ? "expand" : "collapse"}
              size="small"
              variant="ghost-muted"
              disabled={listed().length === 0}
              label={ctx.t(allCollapsed() ? "changes.expandAll" : "changes.collapseAll")}
              onClick={toggleAll}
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
          <span class="wcp-files-toggle">
            <ui.Tooltip value={ctx.t(filesToggleLabel())}>
              <ui.IconButton
                icon={treeShown() ? "file-tree-active" : "file-tree"}
                size="small"
                variant="ghost-muted"
                disabled={narrow()}
                pressed={treeShown()}
                label={ctx.t(filesToggleLabel())}
                onClick={() => deps.fileList.set(!deps.fileList.shown())}
              />
            </ui.Tooltip>
          </span>
        </div>
        <Show
          when={commitView() ? rangeLoaded() : changes.loaded}
          fallback={<div class="wcp-empty">{error() ?? ctx.t("changes.loading")}</div>}
        >
          <Show when={files().length > 0} fallback={<div class="wcp-empty">{ctx.t("changes.none")}</div>}>
            <div class="wcp-body">
              <section class="wcp-diff" ref={setScroller}>
                <Show when={listed().length > 0} fallback={<div class="wcp-empty">{ctx.t("changes.noneInMode")}</div>}>
                  <For each={listed()}>
                    {(file) => {
                      const counts = () => countsIn(file, mode())
                      const badge = badgeOf(file.path)
                      return (
                        <div class="wcp-file" ref={(element) => sections.set(file.path, element)}>
                          <div
                            class="wcp-file-head"
                            classList={{ "wcp-selected-head": selected() === file.path }}
                            onClick={() => setCollapsedFiles(file.path, !collapsedFiles[file.path])}
                          >
                            <ui.Icon
                              name={collapsedFiles[file.path] ? "chevron-right" : "chevron-down"}
                              size="small"
                              class="wcp-chevron"
                            />
                            <Show when={!commitView()}>
                              <Checkbox
                                state={stageStateOf([file])}
                                label={file.path}
                                onToggle={() => toggle([file])}
                              />
                            </Show>
                            <span class="wcp-badge" style={{ color: badge.color }}>
                              {badge.label}
                            </span>
                            <span class="wcp-path" title={file.path}>
                              {file.path}
                            </span>
                            <span
                              class="wcp-copy-path"
                              data-copied={copiedPath() === file.path ? "" : undefined}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <ui.Tooltip
                                value={ctx.t(copiedPath() === file.path ? "changes.copied" : "changes.copyPath")}
                              >
                                <ui.IconButton
                                  icon={copiedPath() === file.path ? "check" : "copy"}
                                  size="small"
                                  variant="ghost-muted"
                                  label={ctx.t("changes.copyPath")}
                                  onClick={() => void copyPath(file.path)}
                                />
                              </ui.Tooltip>
                            </span>
                            <Show when={counts().added}>
                              <span class="wcp-added">+{counts().added}</span>
                            </Show>
                            <Show when={counts().deleted}>
                              <span class="wcp-deleted">−{counts().deleted}</span>
                            </Show>
                            <span class="wcp-spacer" />
                            <span class="wcp-head-actions" onClick={(event) => event.stopPropagation()}>
                              <span class="wcp-explain-wrap" data-targeted={selectionFor(file.path) ? "" : undefined}>
                                <ui.Button
                                  size="small"
                                  variant="ghost"
                                  disabled={!canExplain()}
                                  onClick={() => explain(file)}
                                >
                                  {selectionFor(file.path)
                                    ? ctx.t("changes.explainLines", {
                                        range: lineRangeOf(selectionFor(file.path)!).label,
                                      })
                                    : ctx.t("changes.explain")}
                                </ui.Button>
                              </span>
                              <Show when={file.unstaged && workMode() !== "staged" && !commitView()}>
                                <ui.Tooltip value={ctx.t("changes.revert")}>
                                  <ui.IconButton
                                    icon="arrow-undo-down"
                                    size="small"
                                    variant="ghost-muted"
                                    label={ctx.t("changes.revert")}
                                    onClick={() => void revert([file])}
                                  />
                                </ui.Tooltip>
                              </Show>
                            </span>
                          </div>
                          <Show when={!collapsedFiles[file.path]}>
                            <DiffBody
                              directory={props.directory}
                              file={file}
                              mode={mode()}
                              range={range()}
                              root={scroller()}
                              selection={() => selectionFor(file.path)}
                              onStartSelect={(index, all, shift) => startLineSelect(file.path, index, all, shift)}
                              onExtendSelect={(index, all) => extendLineSelect(file.path, index, all)}
                              onResetSelect={() => clearLineSelection(file.path)}
                            />
                          </Show>
                        </div>
                      )
                    }}
                  </For>
                </Show>
              </section>
              <aside
                class="wcp-tree"
                hidden={!treeShown()}
                style={deps.fileList.width() ? { width: `${deps.fileList.width()}px`, "max-width": "none" } : undefined}
              >
                <div
                  class="wcp-resize"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={ctx.t("changes.resize")}
                  title={ctx.t("changes.resize")}
                  onPointerDown={startResize}
                  onDblClick={() => deps.fileList.setWidth(0)}
                />
                <div class="wcp-search">
                  <ui.TextInput
                    type="search"
                    label={ctx.t("changes.search")}
                    placeholder={ctx.t("changes.search")}
                    value={query()}
                    onInput={setQuery}
                  />
                </div>
                <div class="wcp-row wcp-all">
                  <Show when={!commitView()}>
                    <Checkbox
                      state={stageStateOf(visibleFiles())}
                      label={ctx.t("changes.stageAll")}
                      onToggle={() => toggle(visibleFiles())}
                    />
                  </Show>
                  <span class="wcp-name">{ctx.plural("changes.filesChanged", visibleFiles().length)}</span>
                  <span class="wcp-spacer" />
                  <Show when={canRevert(visibleFiles())}>
                    <span class="wcp-row-revert">
                      <ui.Tooltip value={ctx.t("changes.revertAll")}>
                        <ui.IconButton
                          icon="arrow-undo-down"
                          size="small"
                          variant="ghost-muted"
                          label={ctx.t("changes.revertAll")}
                          onClick={() => void revert(visibleFiles())}
                        />
                      </ui.Tooltip>
                    </span>
                  </Show>
                </div>
                <div class="wcp-list">
                  <TreeRows node={tree()} depth={0} />
                </div>
              </aside>
            </div>
          </Show>
        </Show>
      </div>
    )
  }

  // A file's diff, loaded once it scrolls near the visible area of `root`.
  function DiffBody(props: {
    directory: string
    file: ChangedFile
    mode: DiffMode
    range: { from: string; to: string } | undefined
    root: HTMLElement | undefined
    selection: () => { anchor: number; focus: number } | undefined
    onStartSelect: (index: number, all: readonly DiffLine[], shift: boolean) => void
    onExtendSelect: (index: number, all: readonly DiffLine[]) => void
    onResetSelect: () => void
  }): JSX.Element {
    const [near, setNear] = createSignal(false)
    let placeholder: HTMLDivElement | undefined
    createEffect(() => {
      if (near() || !placeholder) return
      const observer = new IntersectionObserver(
        (entries) => entries.some((entry) => entry.isIntersecting) && setNear(true),
        {
          root: props.root ?? null,
          rootMargin: "800px 0px",
        },
      )
      observer.observe(placeholder)
      onCleanup(() => observer.disconnect())
    })
    const [diff, setDiff] = createSignal<FileDiff>()
    const [failed, setFailed] = createSignal<string>()
    const [open, setOpen] = createStore<Record<number, { top: number; bottom: number } | "all">>({})

    // Reloads when the file, the mode or its line counts change, so edits on disk show up without a click.
    createEffect(() => {
      const key = [
        props.directory,
        props.file.path,
        props.mode,
        JSON.stringify(countsIn(props.file, props.mode)),
        props.file.staged,
        props.file.unstaged,
      ]
      void key
      const range = props.range
      const rpc = deps.rpc()
      if (!rpc || !near() || (props.mode === "range" && !range)) return
      let cancelled = false
      onCleanup(() => (cancelled = true))
      rpc
        .gitFileDiff({
          directory: props.directory,
          path: props.file.path,
          ...(props.file.oldPath ? { oldPath: props.file.oldPath } : {}),
          mode: props.mode,
          untracked: props.file.unstaged === "?" && (props.mode === "unstaged" || props.mode === "all"),
          ...(props.mode === "range" && range ? range : {}),
        })
        .then((result) => {
          if (cancelled) return
          setDiff(result as FileDiff)
          setFailed(undefined)
        })
        .catch((cause: unknown) => !cancelled && setFailed(cause instanceof Error ? cause.message : String(cause)))
    })

    const lines = createMemo(() => parsePatch(diff()?.patch ?? ""))
    const blocks = createMemo(() => blocksOf(lines()))
    createEffect(() => {
      void blocks()
      setOpen({})
      props.onResetSelect()
    })

    // Old and new versions are highlighted as whole texts, then each diff line takes its version's line.
    const html = createMemo(() => {
      const language = languageOf(props.file.path)
      const all = lines()
      const oldLines = all.filter((line) => line.kind !== "add")
      const newLines = all.filter((line) => line.kind !== "del")
      const oldHtml = highlightLines(
        oldLines.map((line) => line.text),
        language,
      )
      const newHtml = highlightLines(
        newLines.map((line) => line.text),
        language,
      )
      const result: string[] = []
      let oldIndex = 0
      let newIndex = 0
      for (const line of all) {
        if (line.kind === "del") result.push(oldHtml[oldIndex++] ?? "")
        else {
          result.push(newHtml[newIndex++] ?? "")
          if (line.kind === "context") oldIndex++
        }
      }
      return result
    })

    const counts = () => countsIn(props.file, props.mode)

    const isSelected = (index: number) => {
      const sel = props.selection()
      if (!sel) return false
      return index >= Math.min(sel.anchor, sel.focus) && index <= Math.max(sel.anchor, sel.focus)
    }

    const Line = (lineProps: { index: number }) => {
      const line = () => lines()[lineProps.index]
      return (
        <div
          class="wcp-line"
          data-kind={line().kind}
          data-selected={isSelected(lineProps.index) ? "" : undefined}
          onPointerEnter={() => props.onExtendSelect(lineProps.index, lines())}
        >
          <span
            class="wcp-num"
            onPointerDown={(event) => {
              if (event.button !== 0) return
              event.preventDefault()
              props.onStartSelect(lineProps.index, lines(), event.shiftKey)
            }}
          >
            {line().kind === "del" ? line().old : line().new}
          </span>
          <span class="wcp-code" innerHTML={html()[lineProps.index] || " "} />
        </div>
      )
    }

    const Gap = (gapProps: { block: Extract<Block, { kind: "gap" }> }) => {
      const state = () => open[gapProps.block.id]
      const shown = () => {
        const value = state()
        if (value === "all") return { top: gapProps.block.to - gapProps.block.from, bottom: 0 }
        return value ?? { top: 0, bottom: 0 }
      }
      const hidden = () => gapProps.block.to - gapProps.block.from - shown().top - shown().bottom
      const range = (from: number, to: number) =>
        Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index)
      const grow = (side: "top" | "bottom") => {
        const current = shown()
        const add = Math.min(EXPAND_STEP, hidden())
        setOpen(
          gapProps.block.id,
          side === "top" ? { ...current, top: current.top + add } : { ...current, bottom: current.bottom + add },
        )
      }
      return (
        <>
          <For each={range(gapProps.block.from, gapProps.block.from + shown().top)}>
            {(index) => <Line index={index} />}
          </For>
          <Show when={hidden() > 0}>
            <div class="wcp-gap">
              <span class="wcp-gap-arrows">
                <button type="button" aria-label={ctx.t("changes.expandDown")} onClick={() => grow("top")}>
                  <ui.Icon name="chevron-down" size="small" />
                </button>
                <button type="button" aria-label={ctx.t("changes.expandUp")} onClick={() => grow("bottom")}>
                  <ui.Icon name="chevron-down" size="small" class="wcp-flip" />
                </button>
              </span>
              <button type="button" class="wcp-gap-label" onClick={() => setOpen(gapProps.block.id, "all")}>
                <span class="wcp-gap-text">{ctx.t("changes.unmodified", { count: hidden() })}</span>
              </button>
            </div>
          </Show>
          <For each={range(gapProps.block.to - shown().bottom, gapProps.block.to)}>
            {(index) => <Line index={index} />}
          </For>
        </>
      )
    }

    return (
      <div class="wcp-file-body" style={{ "--wcp-mono": ctx.appearance.font("mono") }}>
        <Show when={near()} fallback={<div ref={placeholder} class="wcp-placeholder" />}>
          <Show when={!failed()} fallback={<div class="wcp-empty">{failed()}</div>}>
            <Show when={diff()} fallback={<div class="wcp-placeholder wcp-empty">{ctx.t("changes.loading")}</div>}>
              {(value) => (
                <Show
                  when={!value().binary && !value().tooLarge}
                  fallback={
                    <div class="wcp-empty">{ctx.t(value().binary ? "changes.binary" : "changes.tooLarge")}</div>
                  }
                >
                  <div class="wcp-lines">
                    <For each={blocks()}>
                      {(block) =>
                        block.kind === "gap" ? (
                          <Gap block={block} />
                        ) : (
                          <For each={Array.from({ length: block.to - block.from }, (_, index) => block.from + index)}>
                            {(index) => <Line index={index} />}
                          </For>
                        )
                      }
                    </For>
                  </div>
                </Show>
              )}
            </Show>
          </Show>
        </Show>
      </div>
    )
  }

  return { View, panelKey }
}
