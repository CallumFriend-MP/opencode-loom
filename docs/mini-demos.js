;(() => {
  function showPush() {
    const card = document.getElementById("push-other")
    const push = card.querySelector("[data-push]")
    const reset = card.querySelector("[data-reset]")
    const status = card.querySelector("[role=status]")
    push.addEventListener("click", () => {
      push.disabled = true
      push.textContent = "↑0"
      status.textContent = "Pushed fix/fx-rounding. main is still ↓3."
      reset.hidden = false
      reset.focus({ preventScroll: true })
    })
    reset.addEventListener("click", () => {
      reset.hidden = true
      push.disabled = false
      push.textContent = "↑1"
      status.textContent = "One outgoing commit."
      push.focus({ preventScroll: true })
    })
  }

  function showGuardedPull() {
    const card = document.getElementById("guarded-pull")
    const status = card.querySelector("[role=status]")
    const action = card.querySelector("[data-pull]")
    const cancel = card.querySelector("[data-cancel]")
    const initial = status.textContent
    let phase = "idle"
    function show(next, text, label) {
      phase = next
      status.textContent = text
      action.textContent = label
      cancel.hidden = next !== "confirm"
    }
    cancel.addEventListener("click", () => {
      show("idle", "Cancelled. Still ↓2; no files changed.", "Pull ↓2")
      action.focus({ preventScroll: true })
    })
    action.addEventListener("click", () => {
      switch (phase) {
        case "idle":
          show("confirm", "A session is running in this folder. Pull anyway?", "Continue")
          break
        case "confirm":
          show("running", "Pulling… Receiving objects in refunds.", "Close progress")
          setTimeout(() => show("done", "Up to date · ↓0 in refunds.", "Replay"), 4000)
          break
        case "running":
          show("background", "Progress closed. git pull is still running.", "Show progress")
          break
        case "background":
          show("running", "Pulling… Receiving objects in refunds.", "Close progress")
          break
        case "done":
          show("idle", initial, "Pull ↓2")
          break
      }
    })
  }

  function showBranchOwner() {
    const card = document.getElementById("branch-owner")
    const choice = card.querySelector("select")
    const current = card.querySelector("[data-current]")
    const status = card.querySelector("[role=status]")
    card.querySelector("button").addEventListener("click", () => {
      if (choice.value === "busy") {
        status.textContent = `In use by the refunds worktree. Still on ${current.textContent}.`
      } else {
        current.textContent = choice.value === "remote" ? "release/2.4" : "main"
        status.textContent = choice.value === "remote" ? "Tracking origin/release/2.4." : "Back on main."
      }
    })
  }

  function showLineDestination() {
    const card = document.getElementById("line-destination")
    const head = card.querySelector("select")
    const ask = card.querySelector("[data-ask]")
    const comment = card.querySelector("[data-comment]")
    const status = card.querySelector("[role=status]")
    function select(publicComment) {
      const stale = head.value !== "same"
      comment.hidden = stale
      comment.setAttribute("aria-pressed", String(publicComment))
      ask.setAttribute("aria-pressed", String(!publicComment))
      if (stale) status.textContent = "Private only · local HEAD differs from the PR."
      else
        status.textContent = publicComment
          ? "Public · a review comment on #481 at L16–17."
          : "Private · this session gets api.ts:16–17."
    }
    ask.addEventListener("click", () => select(false))
    comment.addEventListener("click", () => select(true))
    head.addEventListener("change", () => select(false))
  }

  function showMove() {
    const card = document.getElementById("moved-block")
    const jump = card.querySelector("button")
    jump.addEventListener("click", () => {
      const atDestination = card.toggleAttribute("data-destination")
      const start = atDestination ? 82 : 38
      card.querySelector("[data-scope]").textContent = atDestination ? "remainingRefundable(…)" : "refundRequest(…)"
      card.querySelectorAll(".pr-hunk-l").forEach((row, index) => {
        row.querySelector(".ln").textContent = String(start + index)
        row.querySelector(".sg").textContent = atDestination ? "+" : "−"
      })
      jump.textContent = atDestination ? "↙ Moved from L38" : "↗ Moved to L82"
      card.querySelector("[role=status]").textContent = atDestination
        ? "New location · L82–84"
        : "Old location · L38–40"
    })
  }

  function showPartialStage() {
    const card = document.getElementById("stage-hunks")
    const hunks = Array.from(card.querySelectorAll("[data-hunk]"))
    const undo = card.querySelector("[data-undo]")
    let last
    function flip(button) {
      const stage = button.getAttribute("aria-pressed") !== "true"
      button.setAttribute("aria-pressed", String(stage))
      button.textContent = stage ? "Unstage" : "Stage"
      button.setAttribute("aria-label", `${button.textContent} ${button.dataset.hunk} hunk`)
      const count = hunks.filter((hunk) => hunk.getAttribute("aria-pressed") === "true").length
      card.querySelector("[role=status]").textContent = `${count} of 2 hunks staged`
    }
    for (const button of hunks)
      button.addEventListener("click", () => {
        flip(button)
        last = button
        undo.disabled = false
      })
    undo.addEventListener("click", () => {
      flip(last)
      last.focus({ preventScroll: true })
      undo.disabled = true
    })
  }

  function showRefresh() {
    const card = document.getElementById("reply-refresh")
    const comment = card.querySelector("[data-incoming]")
    const badge = card.querySelector("[data-new]")
    const button = card.querySelector("button")
    const status = card.querySelector("[role=status]")
    button.addEventListener("click", () => {
      if (comment.hidden) {
        comment.hidden = false
        comment.classList.add("nr")
        badge.hidden = false
        button.textContent = "Mark seen"
        status.textContent = "New reply · draft kept"
      } else if (!badge.hidden) {
        badge.hidden = true
        comment.classList.remove("nr")
        button.textContent = "Replay update"
        status.textContent = "Seen · still unresolved"
      } else {
        comment.hidden = true
        button.textContent = "Receive follow-up"
        status.textContent = "Thread open"
      }
    })
  }

  function showFork() {
    const card = document.getElementById("fork-demo")
    const point = card.querySelector("select")
    const result = card.querySelector("[data-fork-result]")
    const draft = card.querySelector("textarea")
    const action = card.querySelector("button")
    const replies = ["Two POSTs share a key.", "Added the key check."]
    const prompts = Array.from(point.options, (option) => option.textContent)
    action.addEventListener("click", () => {
      const forking = result.hidden
      result.hidden = !forking
      point.disabled = forking
      action.textContent = forking ? "Back to source" : "Fork here"
      const index = point.selectedIndex
      card.querySelector("[role=status]").textContent = forking ? "New fork · draft unsent" : "Original · 3 prompts"
      if (forking) {
        card.querySelector("[data-history]").textContent =
          prompts
            .slice(0, index)
            .map((prompt, i) => `${prompt} → ${replies[i]}`)
            .join("\n") || "No earlier messages."
        draft.value = prompts[index]
        draft.focus({ preventScroll: true })
      } else point.focus({ preventScroll: true })
    })
  }

  function showPrompt() {
    const card = document.getElementById("prompt-sample")
    const input = card.querySelector("textarea")
    const values = { branch: "feat/flag-cache", count: "1" }
    function preview() {
      card.querySelector("[data-expanded-prompt]").textContent =
        input.value.replace(/\{\{\s*(branch|count)\s*\}\}/g, (_, key) => values[key]) || "No sample instruction."
    }
    input.addEventListener("input", preview)
    card.querySelector("button").addEventListener("click", () => {
      input.value = input.defaultValue
      preview()
    })
    preview()
  }

  showPush()
  showGuardedPull()
  showBranchOwner()
  showLineDestination()
  showMove()
  showPartialStage()
  showRefresh()
  showFork()
  showPrompt()
})()
