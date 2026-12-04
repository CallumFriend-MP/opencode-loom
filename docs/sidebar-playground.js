;(() => {
  const $ = (selector, root = document) => root.querySelector(selector)
  const switches = [...document.querySelectorAll("#experiments input")]
  const panes = [...document.querySelectorAll(".specimen")]
  const proposal = $("#proposal")
  const pageSize = 5
  const sample = [
    {
      name: "editor",
      branch: "main",
      git: { pull: 2 },
      sessions: [
        { title: "Release checklist", pin: "global", age: "1d" },
        { title: "Update the command palette", state: "unread", age: "6m" },
        { title: "Review keyboard shortcuts", age: "2h" },
      ],
    },
    {
      name: "editor-autosave",
      branch: "feat/background-draft-recovery",
      pr: 184,
      git: { push: 2, changes: 4 },
      sessions: [
        { title: "Draft format notes", pin: "local", age: "1d" },
        { title: "Trace write latency", state: "running", age: "1m 05s" },
        { title: "Recover a draft", state: "waiting" },
        { title: "Retry failed writes", state: "unread", age: "4m" },
        { title: "Debounce saves", age: "26m" },
        { title: "Compare storage backends", age: "1h" },
        { title: "Choose a migration policy", state: "waiting" },
        { title: "Measure large documents", age: "2h" },
        { title: "Review the unload handler", age: "3h" },
      ],
    },
    {
      name: "editor-export",
      branch: "fix/portable-archives",
      pr: 192,
      draft: true,
      git: { changes: 3 },
      sessions: [
        { title: "Confirm archive permissions", state: "waiting" },
        { title: "Build export fixtures", state: "running", age: "3m 12s" },
      ],
    },
    {
      name: "ui-kit",
      branch: "main",
      git: {},
      sessions: [
        { title: "Inspect menu focus", age: "12m" },
        { title: "Normalize icon sizes", age: "2d" },
      ],
    },
  ]
  sample.forEach((folder) => folder.sessions.forEach((s, index) => (s.id = `${folder.name}-${index}`)))

  function freshState() {
    return {
      folders: structuredClone(sample),
      selected: "editor-autosave-1",
      closed: new Set(["editor-export"]),
      limits: new Map(),
      query: "",
      waitingOnly: false,
      filteredClosed: new Set(),
      unfilteredScroll: 0,
    }
  }
  let state = freshState()

  const icon = (id, extra = "") => `<svg class="ic ${extra}" aria-hidden="true"><use href="#${id}"></use></svg>`
  const report = (message) => ($("#feedback").textContent = message)
  const list = (pane) => $(".session-list", pane)
  const has = (pane, feature) => pane.classList.contains(feature)
  const scoped = (pane) => pane === proposal && state.waitingOnly
  const collapseSet = (pane) => (scoped(pane) ? state.filteredClosed : state.closed)

  function matchesFolder(folder) {
    const q = state.query.trim().toLowerCase()
    return folder.name.includes(q) || folder.branch.includes(q) || (folder.pr && q === `#${folder.pr}`)
  }
  function matchesSession(folder, session) {
    return matchesFolder(folder) || session.title.toLowerCase().includes(state.query.trim().toLowerCase())
  }

  function marker(pane, status, age = "") {
    if (status === "waiting") {
      return `<span class="waiting" title="Waiting for you">${icon("wait")}<span class="${has(pane, "labels") ? "" : "sr-only"}">Waiting</span></span>`
    }
    if (status === "running") {
      return `${age}<span class="running" title="Running"><span class="sr-only">Running</span></span>`
    }
    if (status === "unread") {
      return `<span class="unread-dot" title="Unread"><span class="sr-only">Unread</span></span>`
    }
    return age
  }
  function middleText(text) {
    const end = Math.ceil(text.length * 0.7)
    return `<span class="cut">${text.slice(0, end)}</span><span class="suffix">${text.slice(end)}</span>`
  }
  function sessionRow(pane, folder, s) {
    const active = state.selected === s.id
    const end = marker(pane, s.state, s.pin === "global" ? folder.name : s.age)
    return `<div class="session ${active ? "active" : ""} ${s.state === "unread" ? "unread" : ""}">
      <button class="session-main" data-action="open" data-id="${s.id}" ${active ? 'aria-current="true"' : ""} title="${s.title}">
        ${s.pin ? icon("pin", "pin") : ""}<span class="session-name">${s.title}</span>
        <span class="sr-only">${s.pin ? "Pinned. " : ""}${s.state || ""} ${s.pin === "global" ? folder.name : s.age || ""}</span>
      </button>
      <button class="archive" data-action="archive" data-id="${s.id}" title="Archive ${s.title}" aria-label="Archive ${s.title}">${icon("archive")}</button>
      <span class="row-end" aria-hidden="true">${end}</span>
    </div>`
  }
  const verbs = { pull: "Pull", push: "Push", changes: "Open changes" }
  function gitLabel(action, count) {
    if (action === "changes") return `${count} changed ${count === 1 ? "file" : "files"}`
    return `${count} ${count === 1 ? "commit" : "commits"} to ${action}`
  }
  function folderBlock(pane, folder, rows) {
    const closed = collapseSet(pane).has(folder.name)
    const urgency = closed && ["waiting", "running", "unread"].find((s) => rows.some((row) => row.state === s))
    const active = closed && rows.some((s) => s.id === state.selected)
    const counts = Object.entries(folder.git)
      .map(([key, n]) => {
        const title = `${verbs[key]} · ${gitLabel(key, n)} in ${folder.name}`
        return `<button class="git" data-action="${key}" aria-label="${title}" title="${title}">${icon(key)}${n}</button>`
      })
      .join("")
    const prTitle = `#${folder.pr} · ${folder.draft ? "Draft" : "Open"} pull request`
    const head = `<div class="folder-head ${active ? "active" : ""}"><div class="folder-top">
      <button class="folder-toggle" data-action="folder" aria-expanded="${!closed}" aria-label="${folder.name}${urgency ? `, ${urgency}` : ""}" title="${folder.name}">
        ${icon(closed || !rows.length ? "folder" : "folder-open")}<span class="folder-name">${middleText(folder.name)}</span>
      </button>
      <button class="add" data-action="new" aria-label="New session in ${folder.name}" title="New session">+</button>
      ${urgency ? marker(pane, urgency) : ""}</div>
      <div class="metadata">
        ${folder.pr ? `<button class="pr ${folder.draft ? "" : "open"}" data-action="pr" aria-label="${prTitle}" title="${prTitle}">${icon("pr")}</button>` : ""}
        <span class="branch" title="${folder.branch}">${middleText(folder.branch)}</span>${counts}
      </div></div>`
    const limit = state.limits.get(folder.name) || pageSize
    let shown = rows
    let more = ""
    if (!scoped(pane) && !state.query.trim()) {
      const localPins = rows.filter((s) => s.pin === "local")
      const rest = rows.filter((s) => !s.pin)
      shown = [...localPins, ...rest.filter((s, i) => i < limit || s.id === state.selected)]
      const hidden = rows.length - shown.length
      if (hidden) more += `<button class="more" data-action="more">Show more (${hidden})</button>`
      if (limit > pageSize) more += `<button class="more" data-action="less">Show less</button>`
    }
    const children = closed
      ? ""
      : `<div class="children">${shown.map((s) => sessionRow(pane, folder, s)).join("")}${more}</div>`
    return `<div class="folder ${closed ? "closed" : ""}" data-folder="${folder.name}" role="group" aria-label="${folder.name}">${head}${children}</div>`
  }

  function render(pane) {
    const tree = list(pane)
    const focused = tree.contains(document.activeElement) ? document.activeElement.closest("button") : null
    const focusFolder = focused?.closest("[data-folder]")?.dataset.folder
    const scrollTop = tree.scrollTop
    let pins = ""
    let folders = ""
    let waiting = 0
    for (const folder of state.folders) {
      const matches = folder.sessions.filter((s) => matchesSession(folder, s))
      waiting += matches.filter((s) => s.state === "waiting").length
      const visible = scoped(pane) ? matches.filter((s) => s.state === "waiting") : matches
      pins += visible
        .filter((s) => s.pin === "global")
        .map((s) => sessionRow(pane, folder, s))
        .join("")
      const rows = visible.filter((s) => s.pin !== "global")
      if (rows.length || (!scoped(pane) && matchesFolder(folder))) folders += folderBlock(pane, folder, rows)
    }
    const pinned = pins
      ? `<div class="pinned" role="group" aria-label="Pinned">${has(pane, "pinned-case") ? "<h4>Pinned</h4>" : ""}${pins}</div>`
      : ""
    tree.innerHTML =
      pinned + folders ||
      `<div class="no-results">${scoped(pane) ? "No waiting sessions match." : "No matches."}<button data-action="clear">Clear ${state.query ? "search" : "filter"}</button></div>`
    const scope = $(".scope-bar", pane)
    scope.hidden = !has(pane, "scope")
    $("[data-action=all]", scope).setAttribute("aria-pressed", !scoped(pane))
    const waitingButton = $("[data-action=waiting]", scope)
    waitingButton.setAttribute("aria-pressed", scoped(pane))
    waitingButton.textContent = `Waiting · ${waiting}`
    $(".searchbox input", pane).value = state.query
    if (focused) {
      const parent = focusFolder ? $(`[data-folder="${focusFolder}"]`, tree) : tree
      const target = focused.dataset.id
        ? `[data-action="${focused.dataset.action}"][data-id="${focused.dataset.id}"]`
        : `[data-action="${focused.dataset.action}"]`
      const next = (parent && ($(target, parent) || $(".folder-toggle", parent))) || $(".searchbox input", pane)
      next.focus({ preventScroll: true })
    }
    tree.scrollTop = scrollTop
  }
  function renderBoth() {
    panes.forEach(render)
  }
  function setScope(waiting) {
    if (waiting === state.waitingOnly) return
    if (waiting) state.unfilteredScroll = list(proposal).scrollTop
    state.waitingOnly = waiting
    state.filteredClosed.clear()
    render(proposal)
    list(proposal).scrollTop = waiting ? 0 : state.unfilteredScroll
  }
  function changeQuery(query) {
    state.query = query
    renderBoth()
    panes.forEach((p) => (list(p).scrollTop = 0))
    state.unfilteredScroll = 0
  }
  function act(pane, button) {
    const action = button.dataset.action
    const id = button.dataset.id
    const name = button.closest("[data-folder]")?.dataset.folder
    const folder = state.folders.find((f) => f.name === name || f.sessions.some((s) => s.id === id))
    if (action === "waiting" || action === "all") return setScope(action === "waiting")
    if (action === "clear") return state.query ? changeQuery("") : setScope(false)
    if (!folder) return
    if (action in verbs)
      return report(`Preview: ${verbs[action]} · ${gitLabel(action, folder.git[action])} · ${folder.name}`)
    if (action === "pr")
      return report(`Preview: ${folder.draft ? "Draft" : "Open"} PR #${folder.pr} · ${folder.branch}`)
    if (action === "folder") {
      const closed = collapseSet(pane)
      if (closed.has(name)) closed.delete(name)
      else closed.add(name)
      return scoped(pane) ? render(pane) : renderBoth()
    }
    if (action === "more" || action === "less") {
      state.limits.set(name, action === "less" ? pageSize : (state.limits.get(name) || pageSize) + pageSize)
    }
    if (action === "open") {
      const session = folder.sessions.find((s) => s.id === id)
      state.selected = id
      if (session.state === "unread") delete session.state
      report(`Opened: ${session.title} · ${folder.name}`)
    }
    if (action === "archive") {
      const index = folder.sessions.findIndex((s) => s.id === id)
      const [removed] = folder.sessions.splice(index, 1)
      if (state.selected === id) state.selected = folder.sessions[0]?.id
      report(`Archived in sample: ${removed.title}`)
    }
    if (action === "new") {
      let draft = folder.sessions.find((s) => s.draft)
      if (!draft) {
        draft = { id: `${name}-draft`, title: "New session", age: "now", draft: true }
        folder.sessions.unshift(draft)
      }
      state.selected = draft.id
      state.closed.delete(name)
      setScope(false)
      state.query = ""
      report(`Opened: ${draft.title} · ${name}`)
    }
    renderBoth()
  }
  for (const pane of panes) {
    $(".sidebar", pane).innerHTML = `
      <label class="searchbox">${icon("search")}<input type="search" aria-label="Search sessions in ${pane.id}" placeholder="Search sessions"></label>
      <div class="scope-bar" hidden role="group" aria-label="Filter sessions"><button data-action="all">All sessions</button><button data-action="waiting">Waiting</button></div>
      <div class="session-list" tabindex="0" role="region" aria-label="${pane.id === "current" ? "Current" : "Proposed"} worktree list"></div>`
    $(".searchbox input", pane).addEventListener("input", (e) => changeQuery(e.target.value))
    pane.addEventListener("click", (e) => {
      const button = e.target.closest("button[data-action]")
      if (button) act(pane, button)
    })
  }
  function applySwitches() {
    for (const input of switches) proposal.classList.toggle(input.value, input.checked)
    if (!has(proposal, "scope")) setScope(false)
    const count = switches.filter((s) => s.checked).length
    $("#enabled-count").textContent = `${count} / ${switches.length} on`
    $("#all-on").disabled = count === switches.length
    $("#all-off").disabled = count === 0
    render(proposal)
  }
  $("#experiments").addEventListener("change", applySwitches)
  for (const id of ["all-on", "all-off"]) {
    $(`#${id}`).addEventListener("click", () => {
      switches.forEach((s) => (s.checked = id === "all-on"))
      applySwitches()
    })
  }
  $("#width").addEventListener("change", (e) => {
    document.documentElement.style.setProperty("--sidebar-width", `${e.target.value}px`)
  })
  for (const button of document.querySelectorAll(".mobile-view button")) {
    button.addEventListener("click", () => {
      $(".specimens").dataset.view = button.dataset.view
      document.querySelectorAll(".mobile-view button").forEach((b) => b.setAttribute("aria-pressed", b === button))
    })
  }
  function resetSample() {
    state = freshState()
    renderBoth()
    panes.forEach((p) => (list(p).scrollTop = 0))
    const sessions = sample.reduce((sum, f) => sum + f.sessions.length, 0)
    report(`Sample workspace · ${sample.length} worktrees · ${sessions} sessions`)
  }
  $("#reset").addEventListener("click", resetSample)
  resetSample()
  applySwitches()
})()
