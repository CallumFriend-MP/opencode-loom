import { createEffect, createSignal, For, onCleanup, Show } from "solid-js"
import type { Context } from "@opencode/plugin/gui"
import type { ReviewPrItem, ReviewPrSearch } from "./rpc"

const SEARCH_DEBOUNCE_MS = 250

const relative = (time: number) => {
  if (!Number.isFinite(time) || time <= 0) return ""
  const minutes = Math.floor((Date.now() - time) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

/**
 * Asks which pull request to review in a folder. The search field filters the repo's open PRs on GitHub; a number or
 * a PR URL looks that PR up directly. Resolves with the picked PR, or undefined when the dialog closes.
 */
export function pickReviewPr(
  ctx: Context,
  options: { folder: string; search: (query: string) => Promise<ReviewPrSearch> },
): Promise<ReviewPrItem | undefined> {
  const ui = ctx.ui
  return new Promise((resolve) => {
    let settled = false
    const finish = (item: ReviewPrItem | undefined) => {
      if (settled) return
      settled = true
      resolve(item)
    }
    ctx.dialogs.open((dialog) => {
      onCleanup(() => finish(undefined))
      const [query, setQuery] = createSignal("")
      const [result, setResult] = createSignal<ReviewPrSearch>()
      const [loading, setLoading] = createSignal(true)
      const [highlight, setHighlight] = createSignal(0)
      let list: HTMLDivElement | undefined
      let generation = 0
      // Enter pressed before the search for the latest text returned (say, right after pasting a URL) picks its
      // first result once it arrives.
      let submitPending = false

      createEffect(() => {
        const text = query()
        const current = ++generation
        submitPending = false
        setLoading(true)
        const timer = setTimeout(
          () =>
            void options
              .search(text)
              .catch((cause: unknown): ReviewPrSearch => ({
                status: "error",
                message: cause instanceof Error ? cause.message : String(cause),
                items: [],
              }))
              .then((next) => {
                if (current !== generation) return
                setResult(next)
                setHighlight(Math.max(0, next.items.findIndex(reviewable)))
                setLoading(false)
                if (submitPending) pick(next.items.find((item) => item.state === "open"))
              }),
          text.trim() ? SEARCH_DEBOUNCE_MS : 0,
        )
        onCleanup(() => clearTimeout(timer))
      })

      const items = () => result()?.items ?? []
      // A merged or closed PR has nothing left to review, so it's listed but can't be checked out.
      const reviewable = (item: ReviewPrItem) => item.state === "open"
      const pick = (item: ReviewPrItem | undefined) => {
        if (!item || !reviewable(item)) return
        finish(item)
        dialog.close()
      }
      const move = (delta: number) => {
        const count = items().length
        if (count === 0) return
        const next = (highlight() + delta + count) % count
        setHighlight(next)
        list?.querySelectorAll<HTMLElement>("[data-review-row]")[next]?.scrollIntoView({ block: "nearest" })
      }
      const status = () => {
        const value = result()
        if (!value) return loading() ? ctx.t("loading") : undefined
        if (value.status === "missing") return ctx.t("prs.missing")
        if (value.status === "logged-out") return ctx.t("prs.loggedOut")
        if (value.status === "no-repo") return ctx.t("review.noRepo")
        if (value.status === "mismatch") {
          return ctx.t("review.mismatch", { other: value.message ?? "", repo: value.repo ?? "" })
        }
        if (value.status === "error") return ctx.t("prs.failed", { message: value.message?.split("\n")[0] ?? "" })
        if (value.items.length === 0) return ctx.t(query().trim() ? "prs.noMatch" : "review.none")
        return undefined
      }
      const badge = (item: ReviewPrItem) =>
        item.state === "merged"
          ? ctx.t("review.merged")
          : item.state === "closed"
            ? ctx.t("review.closed")
            : item.draft
              ? ctx.t("review.draft")
              : undefined

      return (
        <ui.Dialog title={ctx.t("review.title", { folder: options.folder })} description={result()?.repo} size="large">
          <div
            class="wrv"
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault()
                move(1)
              } else if (event.key === "ArrowUp") {
                event.preventDefault()
                move(-1)
              }
            }}
          >
            <ui.TextInput
              type="search"
              size="large"
              autofocus
              label={ctx.t("review.search")}
              placeholder={ctx.t("review.search")}
              value={query()}
              onInput={setQuery}
              onSubmit={() => {
                if (loading()) submitPending = true
                else pick(items()[highlight()])
              }}
            />
            <div class="wrv-list" ref={list} role="listbox" aria-label={ctx.t("review.search")}>
              <Show when={status()}>{(text) => <div class="wrv-empty">{text()}</div>}</Show>
              <For each={items()}>
                {(item, index) => (
                  <button
                    type="button"
                    role="option"
                    class="wrv-row"
                    data-review-row
                    aria-selected={highlight() === index()}
                    aria-disabled={!reviewable(item)}
                    data-active={highlight() === index() ? "" : undefined}
                    data-closed={reviewable(item) ? undefined : ""}
                    title={
                      reviewable(item)
                        ? undefined
                        : ctx.t(item.state === "merged" ? "review.mergedHint" : "review.closedHint")
                    }
                    onPointerMove={() => setHighlight(index())}
                    onClick={() => pick(item)}
                  >
                    <span class="wrv-line">
                      <span class="wrv-number">#{item.number}</span>
                      <span class="wrv-title">{item.title}</span>
                      <Show when={badge(item)}>
                        {(text) => (
                          <span class="wrv-badge" data-state={item.state}>
                            {text()}
                          </span>
                        )}
                      </Show>
                    </span>
                    <span class="wrv-sub">
                      <span class="wrv-branch">
                        {item.branch} → {item.base}
                      </span>
                      <Show when={item.fork}>
                        <span class="wrv-badge">{ctx.t("review.fork")}</span>
                      </Show>
                      <Show when={!reviewable(item)}>
                        <span class="wrv-closed-note">
                          {ctx.t(item.state === "merged" ? "review.mergedHint" : "review.closedHint")}
                        </span>
                      </Show>
                      <span class="wrv-meta">
                        @{item.author}
                        <Show when={relative(item.updated)}>{(time) => <> · {time()}</>}</Show>
                      </span>
                    </span>
                  </button>
                )}
              </For>
            </div>
            <div class="wrv-hint">{ctx.t("review.hint")}</div>
          </div>
        </ui.Dialog>
      )
    })
  })
}
