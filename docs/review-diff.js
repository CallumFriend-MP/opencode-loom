function mountReviewDiff(root, { model, selectId, ic, esc, postThread, askLine, openThread }) {
  root.innerHTML = `<div class="review-range">${ic("commit")}<select aria-label="Which changes"></select>
    <span class="review-base"></span></div><div class="review-patches"></div>`
  const select = root.querySelector("select")
  if (selectId) select.id = selectId
  const box = root.querySelector(".review-patches")
  let view = "all",
    selected,
    files = []
  function render(next = view) {
    const pr = model()
    view = next
    selected = undefined
    select.replaceChildren(
      ...["Unstaged", "Staged", "Uncommitted"].map((name) => new Option(name, name.toLowerCase())),
      new Option(`All commits (${pr.commits.length})`, "all"),
      ...pr.commits
        .slice()
        .reverse()
        .map((commit) => new Option(`${commit.sha} · ${commit.title}`, commit.key)),
    )
    select.value = view
    const working = ["unstaged", "staged", "uncommitted"].includes(view)
    root.querySelector(".review-base").textContent = working ? pr.branch : `${pr.branch} → ${pr.base}`
    files = working ? [] : reviewFiles(pr.commits, view)
    box.innerHTML = files.length
      ? files
          .map(
            (file) => `<details open class="review-file" data-file="${file.key}">
      <summary class="fh"><span class="tw">${ic("chev-down")}</span><span class="ft ${file.path.endsWith(".test.ts") ? "test" : "ts"}">TS</span>
        <span class="path"><bdi>${esc(file.path)}</bdi></span><span class="nums"><span class="n a">+${file.add}</span><span class="n r">−${file.del}</span></span></summary>
      <div class="fbody wrap">${file.lines
        .map(
          (line, index) => `<div class="dl ${{ add: "a", del: "d", ctx: "ctx" }[line.kind]}">
        <button type="button" class="ln" data-line="${index}" aria-label="Select ${{ add: "added", del: "removed", ctx: "context" }[line.kind]} line ${line.n} in ${esc(file.path)}">${line.n}</button><code>${esc(line.text)}</code>
      </div>`,
        )
        .join("")}</div></details>`,
          )
          .join("")
      : '<p class="review-empty">Working tree clean. The PR patch is under All commits.</p>'
    box.scrollTop = 0
  }
  function reveal(path) {
    let file = files.find((file) => file.path === path)
    if (!file) {
      render("all")
      file = files.find((file) => file.path === path)
    }
    if (!file) return
    const section = box.querySelector(`[data-file="${file.key}"]`)
    section.open = true
    box.querySelector(".fh.sel")?.classList.remove("sel")
    section.querySelector(".fh").classList.add("sel")
    box.scrollTop = section.offsetTop
    section.querySelector("summary").focus({ preventScroll: true })
  }
  box.addEventListener("click", (event) => {
    const number = event.target.closest("[data-line]")
    if (number) {
      box.querySelector(".line-tools")?.remove()
      box.querySelector(".lsel")?.classList.remove("lsel")
      const row = number.closest(".dl")
      const file = files.find((file) => file.key === number.closest("[data-file]").dataset.file)
      const index = Number(number.dataset.line)
      selected = { file, index, line: file.lines[index] }
      row.classList.add("lsel")
      row.insertAdjacentHTML(
        "afterend",
        `<div class="line-tools cp-sel-row"><span class="cp-sel-tag">L${selected.line.n}</span>
        <button type="button" class="cp-sbtn pri" data-compose-line="agent">Ask agent</button>
        ${view === "all" ? `<button type="button" class="cp-sbtn" data-compose-line="pr">Comment on PR #${model().number}</button>` : ""}</div>`,
      )
      return
    }
    if (!selected) return
    const tools = box.querySelector(".line-tools")
    const compose = event.target.closest("[data-compose-line]")
    if (compose) {
      const target = compose.dataset.composeLine
      tools.innerHTML = `<form class="cp-icom" data-target="${target}"><label>${target === "pr" ? `Review comment on PR #${model().number}` : "Ask this session’s agent"}
        <textarea required rows="2" placeholder="${target === "pr" ? "Comment on this line" : "What would you like to know?"}"></textarea></label>
        <div class="cp-icom-acts"><span class="cp-sel-tag">L${selected.line.n}</span><button type="button" class="cp-sbtn" data-cancel-line>Cancel</button>
        <button type="submit" class="cp-sbtn pri" disabled>${target === "pr" ? "Post demo comment" : "Send to agent"}</button></div></form>`
      tools.querySelector("textarea").focus()
    }
    if (event.target.closest("[data-cancel-line]")) {
      const gutter = tools.previousElementSibling.querySelector(".ln")
      gutter.click()
      gutter.focus({ preventScroll: true })
    }
    if (event.target.closest("[data-open-thread]")) openThread(selected.thread)
  })
  box.addEventListener("input", (event) => {
    const form = event.target.closest("form")
    if (form) form.querySelector("[type=submit]").disabled = !form.querySelector("textarea").value.trim()
  })
  box.addEventListener("keydown", (event) => {
    if (!event.target.matches("textarea")) return
    if (event.key === "Escape") event.target.form.querySelector("[data-cancel-line]").click()
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      event.target.form.requestSubmit()
    }
  })
  box.addEventListener("submit", (event) => {
    event.preventDefault()
    const text = event.target.querySelector("textarea").value.trim()
    if (!selected || !text) return
    const { file, index, line } = selected
    if (event.target.dataset.target === "agent") {
      askLine(file, line, text)
      event.target.querySelector("[data-cancel-line]").click()
      return
    }
    if (view !== "all") return
    selected.thread = postThread(file, line.n, file.lines.slice(Math.max(0, index - 2), index + 1), text)
    const tools = box.querySelector(".line-tools")
    tools.innerHTML =
      '<span>Comment added</span><button type="button" class="gbtn" data-open-thread>View thread →</button>'
    tools.querySelector("button").focus({ preventScroll: true })
  })
  select.addEventListener("change", () => render(select.value))
  return {
    render,
    reveal,
    all() {
      if (view !== "all") render("all")
    },
  }
}
