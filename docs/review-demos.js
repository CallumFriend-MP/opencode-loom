window.mountReviewDemos = function ({ ic, esc, demoTool, reduced }) {
  const picker = document.getElementById("review-picker")
  const choices = Array.from(picker.querySelectorAll("[data-review-demo]"))
  function selectDemo(key) {
    const selected = choices.find((button) => button.dataset.reviewDemo === key)
    for (const button of choices) {
      button.setAttribute("aria-pressed", String(button === selected))
      document.getElementById(button.getAttribute("aria-controls")).hidden = button !== selected
    }
    return selected
  }
  picker.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-review-demo]")
    if (choice) selectDemo(choice.dataset.reviewDemo)
  })

  function workspace(key, folder) {
    const stage = document.querySelector(`[data-present="${key}"]`)
    const panel = stage.querySelector(".flow-panel")
    const shell = document.getElementById("review-workspace").content.cloneNode(true)
    shell.querySelector("[data-folder]").textContent = folder
    shell.querySelector(".w-panel").append(panel)
    stage.append(shell)
    const log = stage.querySelector("[role=log]")
    const branch = stage.querySelector("[data-branch]")
    const replay = stage.querySelector("[data-replay]")
    let timer
    function line(kind, html) {
      const row = document.createElement("div")
      row.className = kind
      row.innerHTML = html
      log.append(row)
      log.scrollTop = log.scrollHeight
    }
    function tool(icon, name, command, result = "") {
      line("tool", demoTool(ic(icon), name, command, result))
    }
    function reset(ref, intro) {
      clearTimeout(timer)
      branch.textContent = ref
      log.replaceChildren()
      line("used", intro)
    }
    // Replay cancels the one outstanding step, even after the stage moves between page and deck.
    function play(steps) {
      clearTimeout(timer)
      if (reduced) {
        steps.forEach((step) => step())
        return
      }
      let i = 0
      function next() {
        steps[i++]()
        if (i < steps.length) timer = setTimeout(next, 650)
      }
      next()
    }
    return { panel, branch, replay, log, line, tool, reset, play }
  }

  function mountCheckout() {
    const session = workspace("review-checkout", "web-app")
    const panel = session.panel
    const request = panel.querySelector("[data-picker]")
    const result = panel.querySelector("[data-review-result]")
    const checkout = panel.querySelector("[data-checkout]")
    const review = window.mountPrReview({ root: result, session, sample: "flags", ic, esc, selectId: "review-commit" })
    function reset() {
      session.reset("main", "Current checkout: <b>web-app</b>. One review request hasn’t been checked out yet.")
      session.tool("branch", "Git", "git status --short --branch", "main · clean")
      checkout.setAttribute("aria-disabled", "false")
      request.hidden = false
      result.hidden = true
      review.reset({ startPanel: "changes" })
    }
    checkout.addEventListener("click", () => {
      if (checkout.getAttribute("aria-disabled") === "true") return
      checkout.setAttribute("aria-disabled", "true")
      session.play([
        () =>
          session.line(
            "msg-u",
            `<span class="quote">${ic("pr")} Review PR</span><div>Check out #1131 in web-app.</div>`,
          ),
        () => session.tool("branch", "Git", "gh pr checkout 1131", "feat/flag-cache"),
        () => {
          const hadFocus = checkout === document.activeElement
          session.branch.textContent = "feat/flag-cache"
          request.hidden = true
          result.hidden = false
          session.line("used", "Opened <b>Review #1131</b> with the PR panel and both commits against main.")
          if (hadFocus) result.querySelector("select").focus({ preventScroll: true })
        },
      ])
    })
    session.replay.addEventListener("click", reset)
    reset()
  }

  const refunds = workspace("prs", "checkout-api-partial-refunds")
  refunds.log.id = "pr-convo"
  const threads = window.mountPrReview({
    root: refunds.panel,
    session: refunds,
    sample: "refunds",
    ic,
    esc,
    primary: true,
  })
  function resetRefunds() {
    refunds.reset("feat/partial-refunds", "Review session · <b>#481</b>")
    refunds.line("msg-u", "Can we ship partial refunds?")
    refunds.line(
      "msg-a",
      "<p>All three checks pass. There’s still a question on <code>limits.ts:42</code>: should every merchant get the same refund cap?</p>",
    )
    threads.reset()
  }
  refunds.replay.addEventListener("click", resetRefunds)
  resetRefunds()
  mountCheckout()
  const ci = workspace("ci-repair", "web-app")
  const checks = window.mountPrReview({ root: ci.panel, session: ci, sample: "flags", ic, esc })
  function resetCI() {
    ci.reset("feat/flag-cache", "Review session for <b>#1131</b>. The bundle builds, but the expiry test is red.")
    ci.line(
      "msg-a",
      "<p>There’s a cached <code>true</code> and a fresh <code>false</code>. The failed assertion is in Logs.</p>",
    )
    checks.reset({ startTab: "checks" })
  }
  ci.replay.addEventListener("click", resetCI)
  resetCI()
  return selectDemo
}
