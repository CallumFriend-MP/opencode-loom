;(() => {
  const $ = (s) => document.querySelector(s)
  const frame = $("#preview")
  const blockPicker = $("#block")
  const angleList = $("#angles")
  const copyForms = {
    statement: "Short version",
    question: "Fair question",
    mechanics: "Under the hood",
    note: "Field note",
    demo: "Try this",
  }
  const copyInputs = Object.entries(copyForms).map(([key, label]) => {
    const option = $("#wording-option").content.cloneNode(true)
    const input = option.querySelector("input")
    input.value = key
    option.querySelector("small").textContent = label
    $("#wordings").append(option)
    return input
  })
  const formats = {
    original: "Keep the full example and supporting material.",
    guide: "Add three steps for this focus before the existing material.",
    case: "Lead with one concrete example. Readers can reveal the full block.",
  }
  const picks = new Map()
  const last = { site: "intro", deck: "tour-open" }
  let targets = []
  let active
  let navigation = 0
  const origin = location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
  const send = (data) => frame.contentWindow.postMessage(data, origin)
  const sourceFor = (id) => (Object.hasOwn(editorialBlocks, id) ? id : targets.find((item) => item.id === id)?.sourceId)
  const defaults = (id) => {
    const source = sourceFor(id)
    return (
      publishedEditorialChoices[source] || {
        topic: editorialBlocks[source][0].topic,
        copy: "statement",
        format: "original",
      }
    )
  }
  function isDefault(id, pick) {
    const base = defaults(id)
    return pick.topic === base.topic && pick.copy === base.copy && pick.format === base.format
  }
  const current = (id) => picks.get(id) || defaults(id)
  const surface = (item) => (item.slide ? "deck" : "site")
  const neighbors = () => targets.filter((item) => surface(item) === surface(active))
  const angleOf = (id, topic) => editorialBlocks[sourceFor(id)].find((angle) => angle.topic === topic)
  const wording = (item, angle, copy) =>
    item.sourceId && angle.topic === defaults(item.id).topic && copy === defaults(item.id).copy
      ? [item.title, item.lead]
      : angle[copy] || [item.title, item.lead]
  const printed = (title) => title.replace("|", " ")

  function persist() {
    const params = new URLSearchParams()
    if (active.id !== "intro") params.set("at", active.id)
    if ($("#device").value === "phone") params.set("device", "phone")
    for (const [id, pick] of picks) params.set(id, [pick.topic, pick.copy, pick.format].join("."))
    const url = new URL(location.href)
    url.hash = params.toString()
    if (url.href !== location.href) history.replaceState(null, "", url.href)
  }
  function render() {
    const pick = current(active.id)
    const alternatives = editorialBlocks[sourceFor(active.id)]
    const angle = angleOf(active.id, pick.topic)
    const group = neighbors()
    blockPicker.replaceChildren(
      ...group.map(
        (item, i) =>
          new Option(
            `${String(i + 1).padStart(2, "0")} / ${item.name}${picks.has(item.id) ? " · edited" : ""}`,
            item.id,
          ),
      ),
    )
    blockPicker.value = active.id
    $("#previous").disabled = active === group[0]
    $("#next").disabled = active === group.at(-1)
    if (angleList.childElementCount !== alternatives.length) {
      angleList.replaceChildren(
        ...alternatives.map((_, i) => {
          const label = document.createElement("label")
          label.className = "choice"
          const input = document.createElement("input")
          input.type = "radio"
          input.name = "angle"
          input.value = String(i)
          label.append(input, document.createElement("span"))
          return label
        }),
      )
    }
    alternatives.forEach((alternative, i) => {
      const label = angleList.children[i]
      label.querySelector("input").checked = alternative === angle
      label.querySelector("span").textContent = editorialTopics[alternative.topic].label
    })
    for (const input of copyInputs) {
      input.checked = input.value === pick.copy
      const [title, lead] = wording(active, angle, input.value)
      const label = input.closest("label")
      label.querySelector("b").textContent = printed(title)
      label.querySelector(".body-copy").textContent = lead
    }
    $("#format").value = pick.format
    $("#format-note").textContent = formats[pick.format]
    $("#reset").disabled = !picks.has(active.id)
    $("#review").disabled = !picks.size
    $("#count").textContent = String(picks.size)
    $("#site").setAttribute("aria-pressed", String(!active.slide))
    $("#deck").setAttribute("aria-pressed", String(!!active.slide))
    $(".canvas").classList.toggle("phone", $("#device").value === "phone")
    persist()
  }
  function sendDraft(id) {
    const pick = picks.get(id)
    const draft = pick ? editorialDraft(sourceFor(id), pick) : null
    const item = targets.find((target) => target.id === id)
    if (draft && item.sourceId) draft.copy = wording(item, angleOf(id, pick.topic), pick.copy)
    send({ kind: "loom:draft", id, draft })
  }
  function choose(id, navigate) {
    const item = targets.find((item) => item.id === id)
    if (!item) return
    active = item
    last[surface(active)] = id
    render()
    if (navigate) send({ kind: "loom:focus", id, navigation: ++navigation })
  }
  function restore(hash = location.hash) {
    if (!targets.length) return
    const params = new URLSearchParams(hash.slice(1))
    // Older draft links stored a separate slide ID for each PR case.
    const previousPRSlides = ["tour-pr", "tour-checkout", "tour-ci"]
    const previousTarget = params.get("at")
    if (previousPRSlides.includes(previousTarget)) params.set("at", "tour-pr-tools")
    if (!params.has("tour-pr-tools")) {
      const source =
        previousPRSlides.includes(previousTarget) && params.has(previousTarget)
          ? previousTarget
          : previousPRSlides.find((id) => params.has(id))
      if (source) params.set("tour-pr-tools", params.get(source))
    }
    const previous = new Set(picks.keys())
    picks.clear()
    for (const { id } of targets) {
      const [topic, copy, format] = (params.get(id) || "").split(".")
      if (angleOf(id, topic) && Object.hasOwn(copyForms, copy) && Object.hasOwn(formats, format)) {
        const pick = { topic, copy, format }
        if (!isDefault(id, pick)) picks.set(id, pick)
      }
    }
    for (const id of new Set([...previous, ...picks.keys()])) sendDraft(id)
    $("#device").value = params.get("device") === "phone" ? "phone" : "fit"
    const requested =
      targets.find((item) => item.id === params.get("at")) ||
      targets.find((item) => item.slide === Number(params.get("slide")))
    choose(requested?.id || "intro", true)
  }
  function update(patch) {
    const id = active.id
    const pick = { ...current(id), ...patch }
    if (isDefault(id, pick)) picks.delete(id)
    else picks.set(id, pick)
    sendDraft(id)
    render()
  }
  $("#editor").addEventListener("change", ({ target }) => {
    if (target === blockPicker) choose(target.value, true)
    if (target.name === "angle") update({ topic: editorialBlocks[sourceFor(active.id)][Number(target.value)].topic })
    if (target.name === "copy") update({ copy: target.value })
    if (target.id === "format") update({ format: target.value })
  })
  $("#reset").addEventListener("click", () => update(defaults(active.id)))
  for (const [id, offset] of [
    ["previous", -1],
    ["next", 1],
  ]) {
    $("#" + id).addEventListener("click", () => {
      const group = neighbors()
      choose(group[group.indexOf(active) + offset].id, true)
    })
  }
  for (const name of ["site", "deck"]) {
    $("#" + name).addEventListener("click", () => choose(last[name], true))
  }
  $("#device").addEventListener("change", () => {
    if (active) render()
  })
  const small = matchMedia("(max-width: 860px)")
  function showEditor(show) {
    $("#inspector").hidden = !show
    $("#toggle-inspector").setAttribute("aria-expanded", String(show))
  }
  $("#toggle-inspector").addEventListener("click", () => {
    showEditor($("#inspector").hidden)
    if (!$("#inspector").hidden) blockPicker.focus({ preventScroll: true })
  })
  small.addEventListener("change", () => showEditor(!small.matches))
  showEditor(!small.matches)

  $("#review").addEventListener("click", () => {
    const lines = ["Loom · Editorial brief", "Unlisted blocks keep their published wording and format.", ""]
    for (const item of targets.filter(({ id }) => picks.has(id))) {
      const pick = current(item.id)
      const angle = angleOf(item.id, pick.topic)
      const topic = editorialTopics[pick.topic]
      const [title, lead] = wording(item, angle, pick.copy)
      const format = Array.from($("#format").options).find((o) => o.value === pick.format).textContent
      lines.push(
        `${item.slide ? `Slide ${item.slide}` : "Website"} / ${item.name}`,
        `${topic.label} · ${copyForms[pick.copy]} · ${format}`,
        printed(title),
        lead,
      )
      if (pick.format === "case") lines.push(topic.example)
      if (pick.format === "guide") lines.push(...topic.steps.map((s, i) => `${i + 1}. ${s}`))
      lines.push("")
    }
    $("#brief").value = lines.join("\n").trimEnd()
    $("#copy-status").textContent = ""
    $("#review-dialog").showModal()
  })
  $("#copy-brief").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("#brief").value)
      $("#copy-status").textContent = "Copied"
    } catch {
      $("#brief").select()
      $("#copy-status").textContent = "Brief selected. Use your copy shortcut."
    }
  })
  addEventListener("hashchange", (event) => restore(new URL(event.newURL).hash))
  addEventListener("message", ({ source, origin: from, data }) => {
    if (source !== frame.contentWindow || (origin !== "*" && from !== origin)) return
    if (data?.kind === "loom:ready") {
      targets = data.targets.filter(
        ({ id, sourceId }) => Object.hasOwn(editorialBlocks, id) || Object.hasOwn(editorialBlocks, sourceId),
      )
      $("#editor").disabled = false
      restore()
    } else if (data?.kind === "loom:at" && data.navigation === navigation && data.id !== active?.id)
      choose(data.id, false)
  })
  frame.src = "index.html?playground"
})()
