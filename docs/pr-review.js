window.mountPrReview = function ({ root, session, sample, ic, esc, selectId, primary = false }) {
  const fixture = reviewFixtures[sample]
  let pr, busy, received, timer, visible, tab, nextId
  let passedOpen = false
  let searchOpen = false
  const groups = new Map()
  const $ = (selector) => root.querySelector(selector)
  const $$ = (selector) => Array.from(root.querySelectorAll(selector))
  const stage = root.closest(".workflow-win")
  const iconButton = (attr, icon, name) =>
    `<button type="button" class="ibtn" ${attr} aria-label="${name}" data-tip="${name}">${ic(icon)}</button>`
  root.classList.add("review-dock")
  root.innerHTML = `
    <div class="ptabs" role="tablist" aria-label="Review panels">
      <button class="ptab2" data-panel="pr">${ic("pr")} #${fixture.number}</button>
      <button class="ptab2" data-panel="changes" hidden>${ic("changes")} Git changes</button>
    </div>
    <div class="prp" data-view="pr">
      <div class="prp-bar"><span class="repo-id">${fixture.repo}</span><b class="repo-num">#${fixture.number}</b><div class="end">
        <details class="review-menu"><summary aria-label="More options" data-tip="More options">${ic("dots")}</summary>
          <div><button data-copy-branch>Copy branch name</button><button data-collapse>Collapse all threads</button></div></details>
        ${iconButton("data-working-changes", "changes", "View Changes")}
        ${iconButton("data-pr-refresh", "refresh", "Refresh review")}
        ${iconButton("data-expand-review", "expand-h", "Expand panel")}
      </div></div>
      <header class="prp-head"><div class="prp-trow"><span class="prp-sicon" aria-label="Open">${ic("pr")}</span><h4>${fixture.title}</h4></div>
        <div class="pr-mstack"><div class="pr-meta"><button class="br" data-copy-branch title="Copy branch name">${fixture.branch} → ${fixture.base}</button>
          <button class="review-stats" data-view-changes aria-label="Open the PR's commits in Changes" data-tip="Open the PR's commits in Changes"><span class="n a"></span> <span class="n r"></span></button></div>
          <div class="pr-meta"><span class="who">@${fixture.author}</span><span class="sep">·</span>2m<span class="sep">·</span><span data-review-status></span>
            ${fixture.author !== fixture.viewer ? '<button class="gbtn" data-approve>✓ Approve</button>' : ""}
            <span class="pr-revs"></span></div></div>
        <div class="review-confirm" hidden><b>Approve #${fixture.number}?</b><span>This records an approving review in the local demo.</span>
          <button class="gbtn" data-cancel-approve>Cancel</button><button class="flow-action" data-confirm-approve>Approve</button></div>
      </header>
      <div class="review-blocker" hidden><button data-go-checks></button><button class="gbtn" data-pr-ci>Fix CI</button></div>
      <nav class="pr-tabs" role="tablist" aria-label="Pull request views">
        ${[
          ["threads", "Threads"],
          ["checks", "Checks"],
          ["convo", "Conversation"],
        ]
          .map(
            ([key, label]) =>
              `<button type="button" class="pr-tab" data-pr-tab="${key}">${label} <span class="tc"></span></button>`,
          )
          .join("")}
        <button class="gbtn" data-pr-seen hidden>Mark seen</button></nav>
      <div class="pr-fbar" data-filters>
        ${iconButton("data-search-threads", "search", "Filter threads")}
        <input type="search" aria-label="Filter threads" placeholder="Filter threads"/>
        <details class="review-menu"><summary aria-label="Thread filters" data-tip="Thread filters">${ic("filter")}</summary>
          <div><label><input type="checkbox" data-resolved/><span></span></label><label><input type="checkbox" data-outdated/><span></span></label>
          <button data-collapse>Collapse all threads</button></div></details>
        <button class="gbtn" data-pr-fix="all"></button><button class="gbtn" data-pr-ask="all"></button>
      </div>
      <div class="review-body"><div class="prp-scroll">
        <div data-body="threads"><p class="review-empty" data-no-threads hidden>No matching threads.</p></div>
        <div data-body="checks" hidden>
          <div class="review-subbar"><span data-check-count></span><button class="gbtn" data-fix-ci>Fix CI</button></div>
          <div data-check-list></div><button class="gbtn" data-passed hidden></button><p class="flow-status" role="status" data-ci-status></p>
        </div>
        <div data-body="convo" hidden><div class="review-subbar"><span data-comment-count></span><button class="gbtn" data-compose>+ Comment</button></div>
          <form class="review-compose" data-convo-form hidden><textarea aria-label="PR conversation comment" placeholder="Comment on this PR"></textarea>
          <button type="button" class="gbtn" data-cancel>Cancel</button><button class="flow-action" type="submit" disabled>Post comment</button></form><div data-convo-list></div></div>
      </div><aside class="review-rail" aria-label="Files with comments" hidden><small>Files with comments</small></aside></div>
      <span class="review-feedback" role="status"></span>
    </div><div data-view="changes" class="review-changes" hidden></div>`
  if (primary) $('[data-view="pr"]').id = "pr-panel"
  const scene = stage.closest("[data-present]").dataset.present
  for (const button of $$("[data-panel], [data-pr-tab]")) {
    const key = button.dataset.panel || button.dataset.prTab
    const pane = button.dataset.panel ? $(`[data-view="${key}"]`) : $(`[data-body="${key}"]`)
    pane.id ||= `${scene}-${key}-pane`
    button.id = `${scene}-${key}-tab`
    button.setAttribute("role", "tab")
    button.setAttribute("aria-controls", pane.id)
    pane.setAttribute("role", "tabpanel")
    pane.setAttribute("aria-labelledby", button.id)
  }
  const diff = mountReviewDiff($('[data-view="changes"]'), {
    model: () => pr,
    selectId,
    ic,
    esc,
    postThread(file, line, hunk, body) {
      const id = nextId++
      pr.threads.push({ id, file: file.key, line, hunk, comments: [{ who: pr.viewer, body }] })
      paint()
      return id
    },
    openThread(id) {
      showPanel("pr")
      $("[type=search]").value = ""
      const thread = pr.threads.find((t) => t.id === id)
      if (thread.done) $("[data-resolved]").checked = true
      setTab("threads")
      jumpToGroup(thread.file, id)
    },
    askLine(file, line, text) {
      session.line(
        "msg-u",
        `<span class="quote">${esc(file.path)}:L${line.n}</span><pre>${esc(line.text)}</pre><div>${esc(text)}</div>`,
      )
      const thread = pr.threads.find(
        (t) => !t.done && t.file === file.key && t.line === line.n && line.kind !== "del" && t.fix?.old === line.text,
      )
      session.line(
        "msg-a",
        `<p>${esc(thread?.assessment ?? "The question and selected line are in this session. Nothing was posted to the PR.")}</p>`,
      )
    },
  })

  function feedback(text) {
    $(".review-feedback").textContent = text
  }
  function selectTab(button, selected) {
    button.classList.toggle("on", selected)
    button.setAttribute("aria-selected", String(selected))
    button.tabIndex = selected ? 0 : -1
    document.getElementById(button.getAttribute("aria-controls")).hidden = !selected
  }
  function showPanel(name, focus = true) {
    for (const button of $$("[data-panel]")) {
      const selected = button.dataset.panel === name
      if (selected) button.hidden = false
      selectTab(button, selected)
      if (selected && focus) button.focus({ preventScroll: true })
    }
  }
  function openDiff(all, path) {
    showPanel("changes")
    if (all) diff.all()
    if (path) diff.reveal(path)
  }
  function setTab(name) {
    tab = name
    for (const button of $$("[data-pr-tab]")) {
      selectTab(button, button.dataset.prTab === name)
    }
    $$(".review-menu").forEach((menu) => (menu.open = false))
    paint()
  }
  function matches(t) {
    const query = $("[type=search]").value.trim().toLowerCase()
    return (
      (!t.done || $("[data-resolved]").checked) &&
      (!t.outdated || !$("[data-outdated]").checked) &&
      (!query ||
        [t.path, ...t.comments.map((c) => c.who + " " + c.body)].some((text) => text.toLowerCase().includes(query)))
    )
  }
  function commentNode(comment) {
    const el = document.createElement("div")
    el.className = "cmt-b"
    el.innerHTML = `<div class="cmt-h"><b>${esc(comment.who)}</b>${comment.who === pr.author ? '<span class="tag">Author</span>' : ""}${comment.bot ? '<span class="tag">Bot</span>' : ""}${comment.role ? `<span class="tag">${esc(comment.role)}</span>` : ""}
      <span class="age">${comment.age || "now"}</span><span class="pb b" data-fresh hidden>New</span></div><p>${esc(comment.body)}</p>`
    return el
  }
  function jumpToGroup(file, threadId) {
    const group = groups.get(file)
    if (!group) return
    group.collapsed = false
    paintThreads()
    const target = threadId ? group.el.querySelector(`[data-thread="${threadId}"]`) : group.el
    $(".prp-scroll").scrollTop = target.offsetTop
    const control =
      threadId && !target.querySelector("[data-reply]").hidden
        ? target.querySelector("[data-reply]")
        : group.el.querySelector("[data-pr-file]")
    control.focus({ preventScroll: true })
  }
  function groupFor(t) {
    if (groups.has(t.file)) return groups.get(t.file)
    const el = document.createElement("section")
    el.className = "thr"
    el.innerHTML = `<div class="thr-h">${iconButton(`data-fold="${t.file}"`, "chev-down", "Collapse file")}
      <span class="sb">TS</span><button class="loc" data-pr-file="${t.file}" title="Reveal ${esc(t.path)} in Changes"><bdi>${esc(t.path)}</bdi></button>
      ${iconButton(`data-copy-file="${t.file}"`, "copy", "Copy file path")}<span data-group-status></span>
      <span class="tc" data-group-count></span><button class="ibtn" data-resolve></button></div><div data-threads></div>`
    $('[data-body="threads"]').append(el)
    const rail = document.createElement("button")
    rail.type = "button"
    rail.dataset.jump = t.file
    rail.textContent = t.path.split("/").at(-1)
    $(".review-rail").append(rail)
    const group = { el, rail, collapsed: false }
    groups.set(t.file, group)
    return group
  }
  function threadNode(t) {
    const el = document.createElement("article")
    el.dataset.thread = t.id
    el.innerHTML = `<div class="review-subbar"><span>Line ${t.line}</span><span data-thread-status></span>
      <button class="ibtn" data-resolve="${t.id}"></button></div>
      <div class="pr-hunk">${t.hunk.map((l) => `<div class="pr-hunk-l ${l.kind}"><span class="ln">${l.n}</span><span class="sg">${l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span><code>${esc(l.text)}</code></div>`).join("")}</div>
      <div data-comments></div>
      <form class="review-compose" data-reply-form="${t.id}" hidden><textarea aria-label="Reply to thread on line ${t.line}" placeholder="Reply to this thread"></textarea>
        <button type="button" class="gbtn" data-cancel>Cancel</button><button type="submit" class="gbtn" data-and-resolve disabled>Reply &amp; resolve</button>
        <button type="submit" class="flow-action" disabled>Post reply</button></form>
      <div class="thr-f"><button class="gbtn" data-reply="${t.id}">Reply</button><span class="end"><button class="gbtn" data-pr-fix="${t.id}">${ic("edit")}Fix</button>
        <button class="gbtn" data-pr-ask="${t.id}" data-review-ask>${ic("comment")}Ask</button></span></div>`
    return el
  }
  function threadStatus(thread) {
    if (thread.done) return '<span class="pb g">Resolved</span>'
    if (thread.outdated) return '<span class="pb y">Outdated</span>'
    return thread.comments.every((c) => c.fresh) ? '<span class="pb b">New thread</span>' : ""
  }
  function resolveButton(button, thread) {
    button.hidden = !thread
    if (!thread) return
    button.dataset.resolve = thread.id
    button.dataset.tip = thread.done ? "Unresolve thread" : "Resolve thread"
    button.setAttribute("aria-label", button.dataset.tip)
    button.innerHTML = ic(thread.done ? "undo" : "check")
  }
  function paintThreads() {
    const files = reviewFiles(pr.commits)
    for (const t of pr.threads) {
      const file = files.find((f) => f.key === t.file)
      t.path = file.path
      if (!t.hunk) {
        const index = file.lines.findIndex((line) => line.kind !== "del" && line.n === t.line)
        t.hunk = file.lines.slice(Math.max(0, index - 2), index + 1)
      }
      const group = groupFor(t)
      let el = group.el.querySelector(`[data-thread="${t.id}"]`)
      if (!el) {
        el = threadNode(t)
        group.el.querySelector("[data-threads]").append(el)
      }
      const comments = el.querySelector("[data-comments]")
      t.comments.forEach((comment, i) => {
        if (!comments.children[i]) comments.append(commentNode(comment))
        const fresh = !!comment.fresh && !t.done
        comments.children[i].querySelector("[data-fresh]").hidden = !fresh
        comments.children[i].classList.toggle("nr", fresh)
      })
      el.hidden = !matches(t)
      el.querySelector("[data-thread-status]").innerHTML = threadStatus(t)
      resolveButton(el.querySelector("[data-resolve]"), t)
      el.querySelector("[data-pr-fix]").hidden = !!t.done
      el.querySelector("[data-reply]").hidden = !!t.done
    }
    const shown = pr.threads.filter(matches)
    let visibleGroups = 0
    for (const [file, group] of groups) {
      const list = shown.filter((t) => t.file === file)
      group.el.hidden = group.rail.hidden = !list.length
      if (!list.length) continue
      visibleGroups++
      const fold = group.el.querySelector("[data-fold]")
      fold.setAttribute("aria-expanded", String(!group.collapsed))
      fold.setAttribute("aria-label", group.collapsed ? "Expand file" : "Collapse file")
      fold.dataset.tip = fold.getAttribute("aria-label")
      fold.innerHTML = ic(group.collapsed ? "chev-right" : "chev-down")
      group.el.querySelector("[data-threads]").hidden = group.collapsed
      const single = list.length === 1 ? list[0] : null
      group.el.querySelector(".loc bdi").textContent = list[0].path + (single ? ":" + single.line : "")
      group.el.querySelector("[data-group-status]").innerHTML = single ? threadStatus(single) : ""
      resolveButton(group.el.querySelector(".thr-h [data-resolve]"), single)
      for (const subbar of group.el.querySelectorAll("article .review-subbar")) subbar.hidden = !!single
      group.el.querySelector("[data-group-count]").textContent = list.length > 1 ? `${list.length} threads` : ""
    }
    $(".review-rail").hidden = tab !== "threads" || visibleGroups < 2
    $("[data-no-threads]").hidden = !!shown.length
    $("[data-no-threads]").textContent = pr.threads.some((t) => !t.done)
      ? "No matching threads."
      : "All threads resolved."
    const actionable = shown.filter((t) => !t.done)
    const input = $("[type=search]")
    input.hidden = pr.threads.length < 4 && !searchOpen && !input.value
    $("[data-search-threads]").hidden = !input.hidden || pr.threads.length < 2
    const resolved = pr.threads.filter((t) => t.done).length
    const outdated = pr.threads.filter((t) => !t.done && t.outdated).length
    for (const [attr, label, count] of [
      ["resolved", "Show resolved", resolved],
      ["outdated", "Hide outdated", outdated],
    ]) {
      const checkbox = $(`[data-${attr}]`)
      checkbox.disabled = !checkbox.checked && !count
      checkbox.nextElementSibling.textContent = `${label} (${count})`
    }
    $("[data-filters]").hidden =
      tab !== "threads" || (input.hidden && pr.threads.length === 1 && !resolved && !outdated)
    for (const action of ["ask", "fix"]) {
      const button = $(`[data-pr-${action}="all"]`)
      button.hidden = actionable.length < 2
      button.textContent = `${action === "ask" ? "Ask" : "Fix"} ${actionable.length === pr.threads.filter((t) => !t.done).length ? "all" : actionable.length}`
    }
    const collapsed = visibleGroups > 0 && [...groups.values()].filter((g) => !g.el.hidden).every((g) => g.collapsed)
    $$("[data-collapse]").forEach((b) => {
      b.textContent = collapsed ? "Expand all threads" : "Collapse all threads"
      b.hidden = !shown.length || (b.closest("[data-filters]") && shown.length < 2)
    })
    $$("[data-pr-ask], [data-pr-fix]").forEach((b) => (b.disabled = busy))
  }
  function paint() {
    paintThreads()
    const passed = pr.checks.filter((c) => c.passed).length
    const failing = pr.checks.filter((c) => !c.passed && !c.pending)
    const checkCount = `${passed}/${pr.checks.length}`
    $('[data-pr-tab="threads"] .tc').textContent = pr.threads.filter((t) => !t.done).length
    $('[data-pr-tab="checks"] .tc').textContent = checkCount
    $('[data-pr-tab="convo"] .tc').textContent = pr.conversation.length
    $('[data-pr-tab="checks"]').dataset.signal = failing.length ? "bad" : passed < pr.checks.length ? "pending" : ""
    const fresh = pr.threads.some((t) => !t.done && t.comments.some((c) => c.fresh))
    $('[data-pr-tab="threads"]').dataset.signal = fresh ? "new" : ""
    $("[data-pr-seen]").hidden = !fresh
    $("[data-check-count]").textContent = `${checkCount} passed`
    $(".review-blocker").hidden = !failing.length
    $("[data-go-checks]").textContent =
      `${failing.length} check${failing.length === 1 ? "" : "s"} failing (${checkCount} passed)`
    $("[data-fix-ci]").hidden = !failing.length
    $("[data-fix-ci]").disabled = $("[data-pr-ci]").disabled = busy || !failing.length
    const hidePassing = passed < pr.checks.length && !passedOpen
    pr.checks.forEach((c, i) => {
      let row = $(`[data-check-row="${i}"]`)
      if (!row) {
        row = document.createElement("div")
        row.dataset.checkRow = i
        row.innerHTML = `<div class="pr-chk"><span data-job></span><span class="nm">${esc(c.name)}</span><span class="dur">${c.duration}</span></div><details class="flow-disclosure"><summary>Logs</summary><pre ${i === 0 ? "data-job-log" : ""}></pre></details>`
        $("[data-check-list]").append(row)
      }
      row.hidden = c.passed && hidePassing
      const badge = row.querySelector("[data-job]")
      badge.className = `pb ${c.passed ? "g" : c.pending ? "y" : "r"}`
      badge.textContent = c.passed ? "Passed" : c.pending ? "Queued" : "Failed"
      row.querySelector("pre").textContent =
        c.log || (c.pending ? "New commit queued. Waiting for a runner." : `${c.passed ? "PASS" : "FAIL"}  ${c.name}`)
    })
    const toggle = $("[data-passed]")
    toggle.hidden = !passed || passed === pr.checks.length
    toggle.textContent = `${passedOpen ? "Hide" : "Show"} ${passed} passed checks`
    toggle.setAttribute("aria-expanded", String(passedOpen))
    $("[data-review-status]").textContent = pr.review
    $("[data-review-status]").dataset.reviewStatus = pr.review === "Changes requested" ? "changes" : ""
    $(".pr-revs").innerHTML = pr.reviewers
      .map(
        (r) =>
          `<span class="pr-rev"><span class="${r.mark === "✓" ? "g" : r.mark === "×" ? "n r" : "y"}">${r.mark}</span>${r.login}</span>`,
      )
      .join("")
    if ($("[data-approve]"))
      $("[data-approve]").hidden = pr.reviewers.some((r) => r.login === pr.viewer && r.mark === "✓")
    const files = reviewFiles(pr.commits)
    $(".review-stats .a").textContent = "+" + files.reduce((n, f) => n + f.add, 0)
    $(".review-stats .r").textContent = "−" + files.reduce((n, f) => n + f.del, 0)
    $(".review-stats").setAttribute(
      "aria-label",
      `${$(".review-stats").textContent.trim()}: open the PR's commits in Changes`,
    )
    $("[data-comment-count]").textContent =
      `${pr.conversation.length} comment${pr.conversation.length === 1 ? "" : "s"}`
    const convo = $("[data-convo-list]")
    pr.conversation.slice(convo.children.length).forEach((c) => {
      const el = commentNode(c)
      el.insertAdjacentHTML(
        "beforeend",
        `<div class="thr-f"><span class="end"><button class="gbtn" data-convo-fix="${convo.children.length}">Fix</button><button class="gbtn" data-convo-ask="${convo.children.length}">Ask</button></span></div>`,
      )
      convo.append(el)
    })
    $$("[data-convo-fix], [data-convo-ask]").forEach((b) => (b.disabled = busy))
  }

  function addFixes(targets, subject) {
    const files = reviewFiles(pr.commits)
    const changes = []
    for (const t of targets) {
      const file = files.find((f) => f.key === t.file)
      if (!t.fix || !file.after.includes(t.fix.old)) continue
      changes.push({
        key: file.key,
        path: file.path,
        start: file.start,
        before: file.after,
        after: file.after.map((line) => (line === t.fix.old ? t.fix.next : line)),
      })
    }
    if (!changes.length) return
    const n = pr.commits.length + 1
    pr.commits.push({ key: `fix-${n}`, sha: `b7ca00${n.toString(16)}`, title: subject, files: changes })
    diff.render()
  }
  function agent(targets, fix, comment) {
    if (busy || !targets.length) return
    busy = true
    paint()
    const first = targets[0]
    const location = comment
      ? "Conversation"
      : targets.length === 1
        ? `${first.path}:${first.line}`
        : `${targets.length} threads`
    const quote = comment ? esc(comment.body) : targets.map((t) => esc(t.comments[0].body)).join("<br>")
    const files = reviewFiles(pr.commits)
    const needsFix = (t) => t.fix && files.find((file) => file.key === t.file)?.after.includes(t.fix.old)
    const steps = [
      () =>
        session.line(
          "msg-u",
          `<span class="quote">${ic("comment")} #${pr.number} · ${esc(location)}</span><div>${quote}</div><div>${fix ? "Make the smallest fix this calls for and run the checks." : "Assess this without editing the code."}</div>`,
        ),
    ]
    if (!fix) {
      steps.push(
        () => session.tool("file", "Read", targets.map((t) => t.path || "PR conversation").join(", ")),
        () =>
          session.line(
            "msg-a",
            targets
              .map(
                (t) =>
                  `<p>${esc(t.fix && !needsFix(t) ? `The branch already includes the fix: ${t.fix.next.trim()}.` : t.assessment || "The note and its context are attached for the agent to assess.")}</p>`,
              )
              .join("") + "<p>No code changed.</p>",
          ),
      )
    } else {
      const patchable = targets.filter(needsFix)
      if (patchable.length) {
        const subject = patchable.length === 1 ? patchable[0].fix.subject : "Address refund review comments"
        steps.push(() => session.tool("branch", "Shell", "git branch --show-current", pr.branch))
        for (const t of patchable) steps.push(() => session.line("msg-a", patchHTML(t)))
        steps.push(
          () => session.tool("check", "Shell", `bun test ${sample === "refunds" ? "refunds" : "flags"}`, "passed"),
          () => session.tool("commit", "Commit", subject),
          () => {
            addFixes(patchable, subject)
            session.tool("up", "Shell", "git push", pr.branch)
          },
        )
        if (!comment)
          for (const t of patchable)
            steps.push(() => {
              t.done = true
              t.comments.push({ who: pr.viewer, body: `${t.fix.subject}. Pushed the change and ran the tests.` })
              session.tool("comment", "Review", t.path, "Replied · resolved")
              paint()
            })
        if (sample === "flags") steps.push(queueChecks, passChecks)
      }
      steps.push(() =>
        session.line(
          "msg-a",
          patchable.length
            ? "<p>The patch is in Git changes under All commits.</p>"
            : "<p>The comment is in the session. No new patch was made.</p>",
        ),
      )
    }
    session.play([
      ...steps,
      () => {
        busy = false
        paint()
      },
    ])
  }
  function patchHTML(thread) {
    return `<div class="flow-patch"><code>${esc(thread.path)}:${thread.line}</code><pre class="removed">− ${esc(thread.fix.old.trim())}</pre><pre class="added">+ ${esc(thread.fix.next.trim())}</pre></div>`
  }
  function queueChecks() {
    pr.checks.forEach((c) => {
      c.passed = false
      c.pending = true
      c.log = ""
    })
    $("[data-ci-status]").textContent = "Waiting for the new commit…"
    paint()
  }
  function passChecks() {
    pr.checks.forEach((c) => {
      c.pending = false
      c.passed = true
    })
    pr.checks[0].log = "PASS  expired hit reloads the flag\nExpected: false\nReceived: false"
    $("[data-ci-status]").textContent = "All checks passed on the new commit."
    paint()
  }
  function fixCI() {
    if (busy || !pr.checks.some((c) => !c.passed && !c.pending)) return
    const t = pr.threads.find((t) => t.file === "cache" && t.fix)
    busy = true
    paint()
    $("[data-ci-status]").textContent = "Investigating the failed check…"
    session.play([
      () =>
        session.line(
          "msg-u",
          `<span class="quote">${ic("checklist")} #1131 · tests / flag expiry</span><div>Fix the failing check on feat/flag-cache. Run the tests before pushing.</div>`,
        ),
      () => session.tool("branch", "Shell", "git branch --show-current", pr.branch),
      () => session.tool("file", "Read", "tests / flag expiry", "expected false, got true"),
      () => session.line("msg-a", `<p>The cache hit returns before checking the timestamp.</p>${patchHTML(t)}`),
      () => session.tool("check", "Shell", "bun test src/flags/cache.test.ts", "2 pass"),
      () => session.tool("commit", "Commit", t.fix.subject),
      () => {
        addFixes([t], t.fix.subject)
        session.tool("up", "Shell", "git push", "CI queued")
        queueChecks()
      },
      () => {
        busy = false
        passChecks()
        session.line(
          "msg-a",
          "<p>Expired entries now fall through to a fresh read. The new commit passed all three checks.</p>",
        )
      },
    ])
  }

  function receive() {
    if (received) return feedback("Up to date")
    const t = pr.threads.find((t) => t.id === pr.update.thread)
    if (!t.done) t.comments.push({ ...pr.update, fresh: true })
    received = true
    paint()
    feedback(t.done ? "Up to date" : "New reply received")
  }
  function scheduleRefresh() {
    clearTimeout(timer)
    if (visible && !received) timer = setTimeout(receive, 30000)
  }
  function reset({ startPanel = "pr", startTab = "threads" } = {}) {
    pr = structuredClone(fixture)
    if (sample === "flags") pr.checks[0].log = "FAIL  expired hit reloads the flag\nExpected: false\nReceived: true"
    busy = false
    received = false
    passedOpen = false
    searchOpen = false
    nextId = Math.max(...pr.threads.map((t) => t.id)) + 1
    groups.clear()
    $$("[data-threads]").forEach((el) => el.closest(".thr").remove())
    $$("[data-jump]").forEach((el) => el.remove())
    $("[data-convo-list]").replaceChildren()
    $("[data-check-list]").replaceChildren()
    $("[type=search]").value = ""
    $("[data-resolved]").checked = $("[data-outdated]").checked = false
    $("[data-convo-form]").reset()
    $("[data-convo-form]").hidden = $(".review-confirm").hidden = true
    $("[data-ci-status]").textContent = sample === "flags" ? "One check needs a look." : ""
    stage.classList.remove("review-expanded")
    $("[data-expand-review]").setAttribute("aria-pressed", "false")
    $("[data-expand-review]").setAttribute("aria-label", "Expand panel")
    $("[data-expand-review]").dataset.tip = "Expand panel"
    $('[data-panel="changes"]').hidden = startPanel !== "changes"
    diff.render(startPanel === "changes" ? "all" : "unstaged")
    setTab(startTab)
    showPanel(startPanel, false)
    $(".prp-scroll").scrollTop = 0
    feedback("")
    scheduleRefresh()
  }
  root.addEventListener("input", (e) => {
    if (e.target.matches("[type=search]")) paintThreads()
    if (e.target.matches(".review-compose textarea")) {
      e.target.form.querySelectorAll("[type=submit]").forEach((b) => (b.disabled = !e.target.value.trim()))
    }
  })
  root.addEventListener("change", (e) => {
    if (e.target.matches("[data-resolved],[data-outdated]")) paintThreads()
  })
  root.addEventListener("focusout", (e) => {
    if (e.target.matches("[type=search]") && !e.target.value) {
      searchOpen = false
      paintThreads()
    }
  })
  root.addEventListener("submit", (e) => {
    const form = e.target.closest("[data-reply-form],[data-convo-form]")
    if (!form) return
    e.preventDefault()
    const body = form.querySelector("textarea").value.trim()
    if (!body) return
    const comment = { who: pr.viewer, body }
    if (form.hasAttribute("data-convo-form")) pr.conversation.push(comment)
    else {
      const thread = pr.threads.find((t) => t.id === Number(form.dataset.replyForm))
      thread.comments.push(comment)
      if (e.submitter?.hasAttribute("data-and-resolve")) thread.done = true
    }
    form.hidden = true
    paint()
    feedback("Comment posted in the local demo")
  })
  root.addEventListener("keydown", (e) => {
    if (e.target.matches("[role=tab]") && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault()
      const tabs = Array.from(e.target.parentElement.querySelectorAll('[role="tab"]:not([hidden])'))
      const next = tabs.indexOf(e.target) + (e.key === "ArrowRight" ? 1 : -1)
      const index = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (next + tabs.length) % tabs.length
      tabs[index].click()
      return tabs[index].focus({ preventScroll: true })
    }
    const form = e.target.closest("[data-reply-form],[data-convo-form]")
    if (form && e.key === "Escape") {
      e.preventDefault()
      form.hidden = true
    }
    if (form && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      form.requestSubmit()
    }
    if (e.key === "Escape") $$(".review-menu[open]").forEach((menu) => (menu.open = false))
  })
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button")
    if (!b || b.closest(".review-changes")) return
    const d = b.dataset
    const t = pr.threads.find((t) => t.id === Number(b.closest("[data-thread]")?.dataset.thread))
    if (d.panel) return showPanel(d.panel)
    if (d.viewChanges !== undefined) return openDiff(true)
    if (d.workingChanges !== undefined) return openDiff(false)
    if (d.prFile) return openDiff(false, pr.threads.find((t) => t.file === d.prFile).path)
    if (d.prTab) return setTab(d.prTab)
    if (d.searchThreads !== undefined) {
      searchOpen = true
      paintThreads()
      return $("[type=search]").focus()
    }
    if (d.goChecks !== undefined) return setTab("checks")
    if (d.prCi !== undefined || d.fixCi !== undefined) return fixCI()
    if (d.passed !== undefined) {
      passedOpen = !passedOpen
      return paint()
    }
    if (d.prRefresh !== undefined) return receive()
    if (d.prSeen !== undefined) {
      pr.threads.forEach((t) => t.comments.forEach((c) => (c.fresh = false)))
      return paint()
    }
    if (d.fold) {
      const g = groups.get(d.fold)
      g.collapsed = !g.collapsed
      return paintThreads()
    }
    if (d.jump) return jumpToGroup(d.jump)
    if (d.collapse !== undefined) {
      setTab("threads")
      const visible = [...groups.values()].filter((g) => !g.el.hidden)
      const collapse = visible.some((g) => !g.collapsed)
      visible.forEach((g) => (g.collapsed = collapse))
      return paintThreads()
    }
    if (d.expandReview !== undefined) {
      const expanded = stage.classList.toggle("review-expanded")
      b.setAttribute("aria-pressed", String(expanded))
      b.setAttribute("aria-label", expanded ? "Collapse panel" : "Expand panel")
      b.dataset.tip = b.getAttribute("aria-label")
      return
    }
    if (d.copyBranch !== undefined || d.copyFile) {
      const list = d.copyFile ? pr.threads.filter((t) => t.file === d.copyFile && matches(t)) : []
      const text = list.length ? list[0].path + (list.length === 1 ? ":" + list[0].line : "") : pr.branch
      try {
        await navigator.clipboard.writeText(text)
        feedback(`Copied ${text}`)
      } catch {
        feedback(text)
      }
      return
    }
    if (d.resolve) {
      const thread = pr.threads.find((thread) => thread.id === Number(d.resolve))
      thread.done = !thread.done
      $(`[data-reply-form="${thread.id}"]`).hidden = true
      return paint()
    }
    if (d.reply || d.compose !== undefined) {
      const form = d.reply ? $(`[data-reply-form="${t.id}"]`) : $("[data-convo-form]")
      const opening = form.hidden
      $$("[data-reply-form]").forEach((other) => (other.hidden = true))
      form.hidden = !opening
      if (opening) {
        form.reset()
        form.querySelectorAll("[type=submit]").forEach((btn) => (btn.disabled = true))
        form.querySelector("textarea").focus({ preventScroll: true })
      }
      return
    }
    if (d.cancel !== undefined) {
      b.form.hidden = true
      return
    }
    if (d.prAsk || d.prFix) {
      const id = d.prAsk || d.prFix
      return agent(id === "all" ? pr.threads.filter((t) => !t.done && matches(t)) : [t], !!d.prFix)
    }
    if (d.convoAsk !== undefined || d.convoFix !== undefined) {
      const comment = pr.conversation[Number(d.convoAsk ?? d.convoFix)]
      const target = pr.threads.find((thread) => thread.id === comment.thread) || comment
      return agent([target], d.convoFix !== undefined, comment)
    }
    if (d.approve !== undefined) {
      $(".review-confirm").hidden = false
      return $("[data-cancel-approve]").focus()
    }
    if (d.confirmApprove !== undefined || d.cancelApprove !== undefined) {
      $(".review-confirm").hidden = true
      if (d.confirmApprove !== undefined) {
        pr.reviewers.find((r) => r.login === pr.viewer).mark = "✓"
        pr.review = "Approved"
        paint()
        feedback(`Approved #${pr.number} in the local demo`)
      } else $("[data-approve]").focus()
    }
  })
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    scheduleRefresh()
  }).observe($('[data-view="pr"]'))
  return { reset }
}
