function mountRecoveryDemo({ ic, esc, reduced }) {
  const cases = [
    {
      id: "pull",
      folder: "checkout-api",
      branch: "feat/refund-cap",
      title: "Pull failed",
      detail: "Your local edit to src/refunds/api.ts would be overwritten.",
      tab: "Fix a failed pull",
      command: "git pull",
      output:
        "error: Your local changes to the following files would be overwritten by merge:\n\tsrc/refunds/api.ts\nPlease commit your changes or stash them before you merge.\nAborting",
      prompt:
        "Pulling feat/refund-cap into this folder failed; git's output is attached. Get the pull done without losing work.",
      steps: [
        ["branch", "Shell", 'git stash push -m "before pull"', "Saved"],
        ["branch", "Shell", "git pull --no-rebase", "2 commits"],
        ["branch", "Shell", "git stash pop", "Reapplied"],
      ],
      reply:
        "Stashed your edit to <code>api.ts</code>, pulled 2 commits and put it back. No conflicts, and nothing was pushed.",
    },
    {
      id: "merge",
      folder: "web-app",
      branch: "feat/multi-currency",
      title: "Merge stopped",
      detail: "Merging origin/main hit a conflict in src/fx/settle.ts.",
      tab: "Fix a failed base merge",
      command: "git merge origin/main",
      output:
        "Auto-merging src/fx/settle.ts\nCONFLICT (content): Merge conflict in src/fx/settle.ts\nAutomatic merge failed; fix conflicts and then commit the result.",
      prompt:
        "Merging origin/main into feat/multi-currency stopped before the merge commit; git's output is attached. Loom stashed nothing: all local changes are still in the worktree.",
      steps: [
        ["file", "Read", "src/fx/settle.ts", "2 conflicts"],
        ["edit", "Edit", "src/fx/settle.ts", "Kept both"],
        ["check", "Shell", "bun test fx", "passed"],
        ["commit", "Commit", "Merge origin/main into feat/multi-currency"],
      ],
      reply:
        "main renamed <code>rateFor</code> while your branch added the payer currency. I kept both and the fx tests pass. Not pushed.",
    },
    {
      id: "rebase",
      folder: "design-system",
      branch: "fix/focus-ring",
      title: "Rebase stopped",
      detail: "Could not apply 4e1a9c2 (tokens: darken focus ring).",
      tab: "Fix a failed base rebase",
      command: "git rebase origin/main",
      output:
        "Rebasing (2/3)\nerror: could not apply 4e1a9c2... tokens: darken focus ring\nCONFLICT (content): Merge conflict in tokens/color.json",
      prompt:
        "Rebasing fix/focus-ring onto origin/main stopped partway; git's output is attached. Loom stashed nothing: all local changes are still in the worktree.",
      steps: [
        ["file", "Read", "tokens/color.json", "1 conflict"],
        ["edit", "Edit", "tokens/color.json", "Resolved"],
        ["branch", "Shell", "git rebase --continue", "3/3 applied"],
      ],
      reply:
        "main moved the focus colour into a semantic token. I pointed your darker value at it and finished the rebase. The next push needs <code>--force-with-lease</code>.",
    },
    {
      id: "switch",
      folder: "checkout-api",
      branch: "fix/date-test",
      title: "Changes not reapplied",
      detail: "Switched to fix/date-test, but your stashed changes conflicted.",
      tab: "Restore changes after a branch switch",
      command: "git stash apply --index 9b3e1f0",
      output:
        "Switched to branch 'fix/date-test'\nCONFLICT (content): Merge conflict in test/dates.test.ts\nThe stash entry is kept in case you need it again.",
      prompt:
        "This folder is now on fix/date-test, but restoring the local changes afterwards failed; git's output is attached.",
      steps: [
        ["file", "Shell", "git stash show -p --include-untracked 9b3e1f0", "3 files"],
        ["edit", "Edit", "test/dates.test.ts", "Resolved"],
        ["check", "Shell", "git diff --stat", "3 files changed"],
      ],
      reply: "All 3 stashed files are back, staged as before. Stash <code>9b3e1f0</code> is kept as a backup.",
    },
    {
      id: "hook",
      folder: "checkout-api",
      branch: "feat/refund-cap",
      title: "Commit failed",
      detail: "The commit-msg hook rejected the WIP subject.",
      tab: "Fix a failed commit hook",
      command: "git commit",
      output:
        'commitlint: subject may not start with "wip:"\n✖ found 1 problem, 0 warnings\nhusky - commit-msg hook exited with code 1\n\nProposed commit message:\nwip: refund cap',
      prompt:
        "A Git hook blocked a commit on feat/refund-cap. Verify the branch is still checked out before editing. Use the attached output and proposed commit message to diagnose the rejection.",
      steps: [
        ["branch", "Shell", "git branch --show-current", "feat/refund-cap"],
        ["file", "Read", "commitlint.config.js", "conventional"],
      ],
      reply:
        "Only the message was rejected. Try <code>feat(refunds): cap partial refunds at the merchant limit</code>. Your staged changes are untouched.",
    },
    {
      id: "push",
      folder: "web-app",
      branch: "feat/multi-currency",
      title: "Push rejected",
      detail: "The remote branch has commits you don’t have locally.",
      tab: "Fix a failed push",
      command: "git push",
      output:
        " ! [rejected]  feat/multi-currency -> feat/multi-currency (fetch first)\nerror: failed to push some refs\nhint: Updates were rejected because the remote contains work that you do not have locally.\n\nThe commit succeeded locally.",
      prompt:
        "Pushing feat/multi-currency failed. Inspect the attached Git output and verify the branch and intended upstream before retrying the push.",
      steps: [
        ["branch", "Shell", "git fetch origin", "1 new commit"],
        ["branch", "Shell", "git merge origin/feat/multi-currency", "No conflicts"],
        ["up", "Shell", "git push", "feat/multi-currency"],
      ],
      reply: "A reviewer had pushed a fixup. I merged it in and pushed again. Nothing was force-pushed or amended.",
    },
    {
      id: "maintenance",
      folder: "web-app",
      branch: "main",
      title: "Git maintenance suggested for web-app",
      detail: "412 local branches · 63 stashes · the last git gc failed.",
      tab: "Clean up web-app",
      button: "Clean up in new session",
      command: "Git maintenance check",
      output: "412 local branches\n63 stashes\n.git/gc.log: There are too many unreachable loose objects",
      prompt:
        "Loom's health check suggests maintenance for the web-app repository; its findings are attached. Clean it up without losing work.",
      steps: [
        ["branch", "Shell", "git for-each-ref refs/heads", "412 branches"],
        ["refresh", "Shell", "git worktree prune && git gc", "Done"],
        ["checklist", "Plan", "Branches and stashes to remove", "2 lists"],
      ],
      reply:
        "Ran <code>git gc</code> and pruned 3 stale worktrees. 388 branches are merged with no open PR and 51 stashes are over 90 days old. Delete them?",
    },
  ]
  const root = document.getElementById("recovery-demo")
  const $ = (selector) => root.querySelector(selector)
  const stack = $("[data-recovery-stack]"),
    tabs = $("[data-recovery-tabs]"),
    log = $("[data-recovery-log]"),
    crumb = $("[data-recovery-crumb]"),
    count = $("[data-recovery-count]")
  $("[data-recovery-folders]").textContent = `Across ${new Set(cases.map((c) => c.folder)).size} folders`
  let opened = [],
    current = null,
    timers = []

  function line(kind, html) {
    const row = document.createElement("div")
    row.className = kind
    row.innerHTML = html
    log.append(row)
    log.scrollTop = log.scrollHeight
  }
  function renderTabs() {
    tabs.innerHTML = (opened.length ? opened : [null])
      .map(
        (c) =>
          `<button type="button" role="tab" class="ptab2${c === current ? " on" : ""}" aria-selected="${c === current}"${c ? ` data-recovery-tab="${c.id}"` : ""}>${ic("sessions")}${esc(c ? c.tab : "Session")}</button>`,
      )
      .join("")
    const active = tabs.querySelector(".on")
    if (active) tabs.scrollLeft = active.offsetLeft - tabs.clientWidth / 2
  }
  function renderFeed() {
    const waiting = cases.length - opened.length
    count.textContent = waiting ? `${waiting} of ${cases.length} waiting for a fix` : "All handed to the agent"
    for (const el of stack.children) {
      const c = cases.find((x) => x.id === el.dataset.case)
      el.toggleAttribute("data-opened", opened.includes(c))
      el.toggleAttribute("data-current", c === current)
      el.querySelector("button").textContent = opened.includes(c) ? "Show session" : c.button || "Fix in new session"
    }
  }
  function stopTimers() {
    timers.forEach(clearTimeout)
    timers = []
  }
  function transcript(c, animate) {
    stopTimers()
    log.replaceChildren()
    line("used", `New session in <b>${esc(c.folder)}</b> · ${esc(c.branch)}`)
    line(
      "msg-u",
      `<span class="quote">${ic("quote")}${esc(c.command)}</span><pre>${esc(c.output)}</pre><div>${esc(c.prompt)}</div>`,
    )
    const rest = [
      ...c.steps.map(
        ([icon, name, code, result]) =>
          () =>
            line(
              "tool",
              `${ic(icon)}<b>${esc(name)}</b><code>${esc(code)}</code><span class="r">${esc(result || "")}</span>`,
            ),
      ),
      () => line("msg-a", `<p>${c.reply}</p>`),
    ]
    if (!animate || reduced) return rest.forEach((step) => step())
    rest.forEach((step, i) => timers.push(setTimeout(step, 250 + i * 520)))
  }
  function show(c, animate) {
    current = c
    crumb.innerHTML = `${esc(c.folder)} / <b>${esc(c.branch)}</b>`
    renderTabs()
    renderFeed()
    transcript(c, animate)
  }
  function reset() {
    stopTimers()
    opened = []
    current = null
    crumb.innerHTML = `checkout-api / <b>feat/refund-cap</b>`
    stack.innerHTML = cases
      .map(
        (c, i) =>
          `<div class="atoast atoast-recovery" data-case="${c.id}"${c.button ? " data-kind=maintenance" : ""} style="animation-delay:${reduced ? 0 : i * 90}ms"><span><strong>${ic(c.button ? "attn" : "circle-x")}${esc(c.title)}</strong><span class="atoast-detail" title="${esc(c.detail)}">${esc(c.detail)}</span><span class="recovery-where">${esc(c.folder)} · ${esc(c.branch)}</span></span><button type="button"></button></div>`,
      )
      .join("")
    log.innerHTML = `<p class="recovery-empty">Pick a failure. <b>Fix in new session</b> opens it here with Git’s output attached.</p>`
    renderTabs()
    renderFeed()
  }
  stack.addEventListener("click", (e) => {
    const button = e.target.closest("button")
    if (!button) return
    const c = cases.find((x) => x.id === button.closest("[data-case]").dataset.case)
    const fresh = !opened.includes(c)
    if (fresh) opened.push(c)
    show(c, fresh)
  })
  tabs.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-recovery-tab]")
    if (tab)
      show(
        cases.find((c) => c.id === tab.dataset.recoveryTab),
        false,
      )
  })
  $("[data-recovery-replay]").onclick = reset
  reset()
}
