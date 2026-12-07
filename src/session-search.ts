import type { Plugin } from "@opencode/plugin"
import type { SessionTextMatch, SessionTextPreview, SessionTextResult, SessionTextSearch } from "./rpc"

// Message search reads OpenCode's own full-text index of session history. The index exists only while the
// experimental `sqlite_fts` flag is on, and is reachable only through the `opencode.session.search` tool, so the
// plugin calls that tool's `execute` directly. It reads the index without a permission check, so no helper session is
// needed.

type Context = Plugin.Context

const TOOL = "opencode_session_search"
const READ_TOOL = "opencode_session_read"
// Messages a preview shows around its match: the match and two on either side.
const PREVIEW_MESSAGES = 5
const LIMIT = 20
const MAX_SNIPPETS = 3
// Subagents can start subagents; this many hops up always reaches the main session in practice.
const MAX_DEPTH = 8

type ToolMatch = { messageID?: unknown; type?: unknown; snippet?: unknown; time?: unknown }
type ToolResult = { sessionID?: unknown; matches?: unknown }
type SessionInfo = Awaited<ReturnType<Context["session"]["get"]>>

const outputOf = (result: { output?: unknown; content?: unknown }) => {
  if (result.output !== undefined && typeof result.output !== "string") return result.output
  const text =
    typeof result.output === "string"
      ? result.output
      : Array.isArray(result.content)
        ? result.content.map((part: { text?: string }) => part.text ?? "").join("")
        : ""
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

const findTool = async (ctx: Context, id = TOOL) => (await ctx.tool.list()).find((tool) => tool.id === id)

const call = async (tool: NonNullable<Awaited<ReturnType<typeof findTool>>>, input: Record<string, unknown>) =>
  outputOf(
    (await tool.execute(input as never, {
      sessionID: "ses_loomsearch" as never,
      agent: undefined as never,
      messageID: "msg_loomsearch" as never,
      id: "call_loomsearch" as never,
      signal: new AbortController().signal,
      progress: async () => {},
    })) as never,
  )

// The index's match times are UTC minutes, as "2026-12-07 13:31".
const timeOf = (value: unknown) => {
  if (typeof value !== "string") return undefined
  const ms = Date.parse(`${value.replace(" ", "T")}Z`)
  return Number.isNaN(ms) ? undefined : ms
}

const KINDS = new Set<SessionTextMatch["kind"]>(["user", "assistant", "compaction", "title"])

export const searchSessionText = async (
  ctx: Context,
  query: string,
  scope: "all" | "project" = "all",
): Promise<SessionTextSearch> => {
  const tool = await findTool(ctx).catch(() => undefined)
  if (!tool) return { status: "unavailable", results: [] }
  const text = query.trim()
  if (!text) return { status: "ok", results: [] }
  let output: unknown
  try {
    output = await call(tool, { query: text, scope, limit: LIMIT })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // OpenCode reports this when its SQLite can't create the full-text table, so turning the flag on doesn't help.
    if (/index is unavailable/i.test(message)) return { status: "unsupported", results: [] }
    return { status: "error", message, results: [] }
  }
  const found = (output as { results?: unknown } | undefined)?.results
  if (!Array.isArray(found)) return { status: "ok", results: [] }

  const sessions = new Map<string, Promise<SessionInfo | undefined>>()
  const info = (sessionID: string) => {
    let pending = sessions.get(sessionID)
    if (!pending) {
      pending = ctx.session.get({ sessionID: sessionID as never }).catch(() => undefined)
      sessions.set(sessionID, pending)
    }
    return pending
  }
  const rootOf = async (sessionID: string) => {
    let current = await info(sessionID)
    for (let depth = 0; current?.parentID && depth < MAX_DEPTH; depth++) {
      const parent = await info(current.parentID)
      if (!parent) break
      current = parent
    }
    return current
  }

  // Results arrive best match first; a subagent's matches join its main session's entry, keeping the rank of the
  // first match.
  const resolved = await Promise.all(
    (found as ToolResult[]).map(async (item) => {
      if (typeof item?.sessionID !== "string") return undefined
      const root = await rootOf(item.sessionID)
      if (!root) return undefined
      const matches = (Array.isArray(item.matches) ? (item.matches as ToolMatch[]) : []).flatMap(
        (match): SessionTextMatch[] => {
          const kind = match.type as SessionTextMatch["kind"]
          if (!KINDS.has(kind) || typeof match.snippet !== "string" || !match.snippet.trim()) return []
          const time = timeOf(match.time)
          return [
            {
              text: match.snippet,
              kind,
              session: item.sessionID as string,
              ...(time !== undefined ? { time } : {}),
              ...(typeof match.messageID === "string" ? { messageID: match.messageID } : {}),
              ...(item.sessionID !== root.id ? { subagent: true } : {}),
            },
          ]
        },
      )
      return { root, matches }
    }),
  )
  const byRoot = new Map<string, SessionTextResult>()
  for (const entry of resolved) {
    if (!entry) continue
    const { root, matches } = entry
    const existing = byRoot.get(root.id)
    if (existing) {
      existing.matches.push(...matches)
      continue
    }
    byRoot.set(root.id, {
      sessionID: root.id,
      title: root.title || "",
      directory: root.location.directory,
      updated: root.time.updated,
      archived: root.time.archived !== undefined,
      fork: root.fork !== undefined,
      matches: [...matches],
    })
  }

  // A fork starts as a copy of its parent, so its early excerpts repeat ones already listed. Originals keep theirs;
  // a fork keeps only what it added, and drops out when that is nothing.
  const results = [...byRoot.values()]
  const seen = new Set<string>()
  const excerpts = (result: SessionTextResult) => result.matches.filter((match) => match.kind !== "title")
  for (const result of results) if (!result.fork) for (const match of excerpts(result)) seen.add(match.text)
  const kept = results.flatMap((result) => {
    const own = excerpts(result).filter((match) => {
      if (!result.fork) return true
      if (seen.has(match.text)) return false
      seen.add(match.text)
      return true
    })
    const unique = own.filter((match, index) => own.findIndex((other) => other.text === match.text) === index)
    if (unique.length > 0) return [{ ...result, matches: unique.slice(0, MAX_SNIPPETS) }]
    if (result.fork && excerpts(result).length > 0) return []
    const title = result.matches.find((match) => match.kind === "title")
    return title ? [{ ...result, matches: [title] }] : []
  })
  return { status: "ok", results: kept, ...(found.length >= LIMIT ? { limited: true } : {}) }
}

type ReadMessage = { messageID?: unknown; type?: unknown; time?: unknown; text?: unknown }
// What a preview shows of each message type: a shell command you ran reads as yours; text a plugin or the system
// injected, and loaded skills, are left out.
const PREVIEW_KINDS: Record<string, SessionTextPreview["messages"][number]["kind"]> = {
  user: "user",
  shell: "user",
  assistant: "assistant",
  compaction: "compaction",
}

/** The messages around `messageID`, for previewing a match without opening its session. */
export const readSessionText = async (
  ctx: Context,
  sessionID: string,
  messageID: string,
): Promise<SessionTextPreview> => {
  const tool = await findTool(ctx, READ_TOOL).catch(() => undefined)
  if (!tool) return { status: "unavailable", messages: [] }
  try {
    const output = await call(tool, { sessionID, messageID, direction: "around", limit: PREVIEW_MESSAGES })
    const found = (output as { messages?: unknown } | undefined)?.messages
    if (!Array.isArray(found)) return { status: "ok", messages: [] }
    const messages = (found as ReadMessage[]).flatMap((message): SessionTextPreview["messages"] => {
      const kind = PREVIEW_KINDS[String(message.type)]
      const text = typeof message.text === "string" ? message.text.trim() : ""
      if (!kind || typeof message.messageID !== "string" || !text) return []
      const time = timeOf(message.time)
      return [{ messageID: message.messageID, kind, text, ...(time !== undefined ? { time } : {}) }]
    })
    return { status: "ok", messages }
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error), messages: [] }
  }
}
