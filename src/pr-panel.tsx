import { createEffect, createSignal, For, onCleanup, Show, type JSX } from "solid-js"
import type { RpcClient } from "@opencode/client"
import type { Context } from "@opencode/plugin/gui"
import type { Loom, PullRequestDetails } from "./rpc"

type Rpc = RpcClient<typeof Loom>
type Details = NonNullable<PullRequestDetails["pr"]>

const REFRESH_MS = 180_000

const relative = (time: number) => {
  const minutes = Math.round((Date.now() - time) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

/** A side-panel tab with one pull request: its state and unresolved review threads. */
export function createPrPanel(ctx: Context, deps: { rpc: () => Rpc | undefined }) {
  const ui = ctx.ui
  const panelKey = `${ctx.id}:pr`
  const [target, setTarget] = createSignal<{ repo: string; number: number }>()

  function View(): JSX.Element {
    const [result, setResult] = createSignal<PullRequestDetails>()
    const [loading, setLoading] = createSignal(false)
    let generation = 0
    const load = async () => {
      const rpc = deps.rpc()
      const pr = target()
      if (!rpc || !pr) return
      const current = ++generation
      setLoading(true)
      try {
        const next = (await rpc.githubPullRequest(pr)) as PullRequestDetails
        if (current === generation) setResult(next)
      } catch (cause) {
        if (current === generation) setResult({ status: "error", message: String(cause) })
      } finally {
        if (current === generation) setLoading(false)
      }
    }
    createEffect(() => {
      void target()
      setResult(undefined)
      void load()
    })
    const timer = setInterval(() => {
      if (!document.hidden && document.hasFocus()) void load()
    }, REFRESH_MS)
    onCleanup(() => clearInterval(timer))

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
      <div class="wpr">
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
                <h2 class="wpr-title">{pr().title}</h2>
                <div class="wpr-badges">
                  <span class="wpr-badge" data-kind={pr().draft ? "draft" : "open"}>
                    {ctx.t(pr().draft ? "prs.draft" : "pr.open")}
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
                </h3>
                <Show when={pr().threads.length > 0} fallback={<p class="wpr-muted">{ctx.t("pr.allResolved")}</p>}>
                  <For each={pr().threads}>
                    {(thread) => (
                      <article class="wpr-thread">
                        <div class="wpr-thread-path wpr-mono">
                          {thread.path}
                          <Show when={thread.line}>:{thread.line}</Show>
                          <Show when={thread.outdated}>
                            <span class="wpr-badge" data-kind="outdated">
                              {ctx.t("pr.outdated")}
                            </span>
                          </Show>
                        </div>
                        <For each={thread.comments}>
                          {(comment) => (
                            <div class="wpr-comment">
                              <div class="wpr-comment-head">
                                <span class="wpr-author">{comment.author}</span>
                                <span class="wpr-muted">{relative(comment.created)}</span>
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

  return { View, panelKey, setTarget, target }
}
