import { createEffect, createSignal, For, onCleanup, Show, type JSX } from "solid-js"
import type { RpcClient } from "@opencode/client"
import type { Context } from "@opencode/plugin/gui"
import type { Loom, PullRequestDetails, ReviewThread } from "./rpc"

type Rpc = RpcClient<typeof Loom>
type Details = NonNullable<PullRequestDetails["pr"]>

// Polls only while the panel is on screen and the window focused: one small GitHub query per tick.
const POLL_MS = 30_000

const relative = (time: number) => {
  const minutes = Math.round((Date.now() - time) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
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

/** A side-panel tab with one pull request: its state and unresolved review threads. */
export type PrTarget = { repo: string; number: number }

export function createPrPanel(
  ctx: Context,
  deps: {
    rpc: () => Rpc | undefined
    /** The pull request shown for each session, kept across reloads. */
    targetOf: (sessionID: string) => PrTarget | undefined
    /** The folder's checked-out branch, if known. */
    branchOf: (directory: string) => string | undefined
    switchBranch: (directory: string) => void
  },
) {
  const ui = ctx.ui
  const panelKey = `${ctx.id}:pr`

  function View(props: { sessionID: string; directory: string }): JSX.Element {
    const target = () => deps.targetOf(props.sessionID)
    const [result, setResult] = createSignal<PullRequestDetails>()
    const [loading, setLoading] = createSignal(false)
    let root: HTMLDivElement | undefined
    // Comments present at the first load of this PR; anything that arrives later is marked new.
    let seen: Set<string> | undefined
    const [fresh, setFresh] = createSignal<ReadonlySet<string>>(new Set())
    let generation = 0
    const load = async () => {
      const rpc = deps.rpc()
      const pr = target()
      if (!rpc || !pr) return
      const current = ++generation
      setLoading(true)
      try {
        const next = (await rpc.githubPullRequest(pr)) as PullRequestDetails
        if (current !== generation) return
        const urls = (next.pr?.threads ?? []).flatMap((thread) => thread.comments.map((comment) => comment.url))
        if (next.pr) {
          if (!seen) seen = new Set(urls)
          else setFresh(new Set(urls.filter((url) => !seen?.has(url))))
        }
        setResult(next)
      } catch (cause) {
        if (current === generation) setResult({ status: "error", message: String(cause) })
      } finally {
        if (current === generation) setLoading(false)
      }
    }
    createEffect(() => {
      void target()?.number
      void target()?.repo
      seen = undefined
      setFresh(new Set<string>())
      setResult(undefined)
      void load()
    })
    // Side panels stay mounted while another tab is in front, so visibility is checked on each tick.
    const onScreen = () => !!root && root.checkVisibility() && !document.hidden && document.hasFocus()
    const timer = setInterval(() => {
      if (onScreen()) void load()
    }, POLL_MS)
    onCleanup(() => clearInterval(timer))
    const markSeen = () => {
      for (const url of fresh()) seen?.add(url)
      setFresh(new Set<string>())
    }
    // Sends the threads to the open session's agent as a quoted prompt that asks for an assessment, not changes.
    const composer = () => ctx.screen.current()?.composer
    const canAsk = () => !!composer()?.delivery() && !!composer()?.quotable()
    const ask = (pr: Details, threads: readonly ReviewThread[], mode: "assess" | "fix" = "assess") => {
      const target = composer()
      if (!target || threads.length === 0) return
      const commentID = `${ctx.id}:pr-${pr.number}-${Date.now()}`
      target.attach({
        type: "quote",
        commentID,
        text: [
          `${pr.repo}#${pr.number}: ${pr.title} (${pr.branch} → ${pr.base}, ${pr.url})`,
          ...threads.map((thread) =>
            mode === "fix" ? `${threadText(thread)}\n\n${handles(pr, thread)}` : threadText(thread),
          ),
        ].join("\n\n---\n\n"),
        comment:
          mode === "fix"
            ? ctx.t(threads.length === 1 ? "pr.fixOnePrompt" : "pr.fixAllPrompt", {
                count: threads.length,
                branch: pr.branch,
              })
            : ctx.t(threads.length === 1 ? "pr.askOnePrompt" : "pr.askAllPrompt", { count: threads.length }),
        source: { label: `#${pr.number}`, icon: "comment", subject: `pull request ${pr.repo}#${pr.number}` },
      })
      target.send(commentID)
    }

    const freshIn = (thread: { comments: { url: string }[] }) =>
      thread.comments.filter((comment) => fresh().has(comment.url)).length

    const status = () => {
      const value = result()
      if (!target()) return ctx.t("pr.none")
      if (!value) return ctx.t("loading")
      if (value.status === "missing") return ctx.t("prs.missing")
      if (value.status === "logged-out") return ctx.t("prs.loggedOut")
      if (value.status === "error" || !value.pr) return ctx.t("prs.failed", { message: value.message ?? "" })
      return undefined
    }

    const reviewLabel = (pr: Details) =>
      pr.review === "APPROVED"
        ? ctx.t("prs.approved")
        : pr.review === "CHANGES_REQUESTED"
          ? ctx.t("prs.changes")
          : pr.review === "REVIEW_REQUIRED"
            ? ctx.t("prs.reviewRequired")
            : undefined
    const checksLabel = (pr: Details) =>
      pr.checks === "SUCCESS"
        ? ctx.t("prs.checksPassed")
        : pr.checks === "FAILURE" || pr.checks === "ERROR"
          ? ctx.t("prs.checksFailed")
          : pr.checks
            ? ctx.t("prs.checksRunning")
            : undefined

    return (
      <div class="wpr" ref={root}>
        <Show when={!status() && result()?.pr} fallback={<div class="wpr-empty">{status()}</div>}>
          {(pr) => (
            <div class="wpr-scroll">
              <header class="wpr-head">
                <div class="wpr-repo">
                  <span>
                    {pr().repo} #{pr().number}
                  </span>
                  <span class="wpr-spacer" />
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
                </div>
                <h2 class="wpr-title">
                  <a
                    href={pr().url}
                    title={ctx.t("pr.openOnGitHub")}
                    onClick={(event) => {
                      event.preventDefault()
                      ctx.system.openExternal(pr().url)
                    }}
                  >
                    {pr().title}
                  </a>
                </h2>
                <div class="wpr-badges">
                  <span
                    class="wpr-badge"
                    data-kind={
                      pr().state === "MERGED"
                        ? "merged"
                        : pr().state === "CLOSED"
                          ? "closed"
                          : pr().draft
                            ? "draft"
                            : "open"
                    }
                  >
                    {ctx.t(
                      pr().state === "MERGED"
                        ? "pr.merged"
                        : pr().state === "CLOSED"
                          ? "pr.closed"
                          : pr().draft
                            ? "prs.draft"
                            : "pr.open",
                    )}
                  </span>
                  <Show when={reviewLabel(pr())}>
                    {(label) => (
                      <span class="wpr-badge" data-review={pr().review}>
                        {label()}
                      </span>
                    )}
                  </Show>
                  <Show when={checksLabel(pr())}>
                    {(label) => (
                      <span class="wpr-badge" data-checks={pr().checks}>
                        {label()}
                      </span>
                    )}
                  </Show>
                  <Show when={pr().mergeable === "CONFLICTING"}>
                    <span class="wpr-badge" data-kind="conflict">
                      {ctx.t("pr.conflicts")}
                    </span>
                  </Show>
                </div>
                <Show when={deps.branchOf(props.directory)}>
                  {(current) => (
                    <Show when={current() !== pr().branch}>
                      <div class="wpr-notice">
                        <span>{ctx.t("pr.otherBranch", { current: current(), branch: pr().branch })}</span>
                        <ui.Button size="small" variant="ghost" onClick={() => deps.switchBranch(props.directory)}>
                          {ctx.t("pr.switchBranch")}
                        </ui.Button>
                      </div>
                    </Show>
                  )}
                </Show>
                <dl class="wpr-facts">
                  <dt>{ctx.t("pr.author")}</dt>
                  <dd>{pr().author}</dd>
                  <dt>{ctx.t("pr.branches")}</dt>
                  <dd class="wpr-mono">
                    {pr().branch} → {pr().base}
                  </dd>
                  <dt>{ctx.t("pr.size")}</dt>
                  <dd>
                    {ctx.plural("pr.files", pr().files)} <span class="wpr-added">+{pr().additions}</span>{" "}
                    <span class="wpr-deleted">−{pr().deletions}</span>
                  </dd>
                  <dt>{ctx.t("pr.updated")}</dt>
                  <dd>{relative(pr().updated)}</dd>
                </dl>
              </header>

              <section class="wpr-section">
                <h3>
                  {ctx.t("pr.unresolved")} <span class="wpr-count">{pr().threads.length}</span>
                  <Show when={fresh().size > 0}>
                    <span class="wpr-new">{ctx.t("pr.newCount", { count: fresh().size })}</span>
                  </Show>
                  <span class="wpr-spacer" />
                  <Show when={fresh().size > 0}>
                    <ui.Button size="small" variant="ghost" onClick={markSeen}>
                      {ctx.t("pr.markSeen")}
                    </ui.Button>
                  </Show>
                  <Show when={pr().threads.length > 1}>
                    <ui.Tooltip value={ctx.t("pr.fixAllHint")}>
                      <ui.Button
                        size="small"
                        variant="ghost"
                        icon="edit"
                        disabled={!canAsk()}
                        onClick={() => ask(pr(), pr().threads, "fix")}
                      >
                        {ctx.t("pr.fixAll")}
                      </ui.Button>
                    </ui.Tooltip>
                    <ui.Tooltip value={ctx.t("pr.askAllHint")}>
                      <ui.Button
                        size="small"
                        variant="ghost"
                        icon="comment"
                        disabled={!canAsk()}
                        onClick={() => ask(pr(), pr().threads)}
                      >
                        {ctx.t("pr.askAll")}
                      </ui.Button>
                    </ui.Tooltip>
                  </Show>
                </h3>
                <Show when={pr().threads.length > 0} fallback={<p class="wpr-muted">{ctx.t("pr.allResolved")}</p>}>
                  <For each={pr().threads}>
                    {(thread) => (
                      <article
                        class="wpr-thread"
                        classList={{ "wpr-thread-new": freshIn(thread) === thread.comments.length }}
                      >
                        <div class="wpr-thread-head">
                          <div class="wpr-thread-path">
                            <span class="wpr-mono">
                              {thread.path}
                              <Show when={thread.line}>:{thread.line}</Show>
                            </span>
                            <Show when={freshIn(thread) === thread.comments.length}>
                              <span class="wpr-badge" data-kind="new">
                                {ctx.t("pr.newThread")}
                              </span>
                            </Show>
                            <Show when={thread.outdated}>
                              <span class="wpr-badge" data-kind="outdated">
                                {ctx.t("pr.outdated")}
                              </span>
                            </Show>
                          </div>
                          <div class="wpr-thread-actions">
                            <ui.Tooltip value={ctx.t("pr.fixOneHint")}>
                              <ui.Button
                                size="small"
                                variant="ghost"
                                icon="edit"
                                disabled={!canAsk()}
                                onClick={() => ask(pr(), [thread], "fix")}
                              >
                                {ctx.t("pr.fixOne")}
                              </ui.Button>
                            </ui.Tooltip>
                            <ui.Tooltip value={ctx.t("pr.askOneHint")}>
                              <ui.Button
                                size="small"
                                variant="ghost"
                                icon="comment"
                                disabled={!canAsk()}
                                onClick={() => ask(pr(), [thread])}
                              >
                                {ctx.t("pr.askOne")}
                              </ui.Button>
                            </ui.Tooltip>
                          </div>
                        </div>
                        <For each={thread.comments}>
                          {(comment) => (
                            <div class="wpr-comment" classList={{ "wpr-comment-new": fresh().has(comment.url) }}>
                              <div class="wpr-comment-head">
                                <span class="wpr-author">{comment.author}</span>
                                <span class="wpr-muted">{relative(comment.created)}</span>
                                <Show when={fresh().has(comment.url)}>
                                  <span class="wpr-badge" data-kind="new">
                                    {ctx.t("pr.new")}
                                  </span>
                                </Show>
                              </div>
                              <ui.Markdown text={comment.body} class="wpr-markdown" />
                            </div>
                          )}
                        </For>
                      </article>
                    )}
                  </For>
                </Show>
              </section>
            </div>
          )}
        </Show>
      </div>
    )
  }

  return { View, panelKey }
}
