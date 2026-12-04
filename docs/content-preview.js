function editorialCopyNodes(block) {
  return {
    heading: block.querySelector(".ed-title, .sec-head h2, .ps-head h2"),
    lead: block.querySelector(".ed-lede, .sec-head .lede, .ed-cue"),
  }
}

const renderEditorialBlock = (() => {
  const originals = new WeakMap()
  const published = Object.fromEntries(
    Object.entries(publishedEditorialChoices).map(([id, pick]) => [id, editorialDraft(id, pick)]),
  )
  function element(tag, text, className) {
    const el = document.createElement(tag)
    el.textContent = text
    if (className) el.className = className
    return el
  }
  return function render(block, override, fit) {
    const draft = override ?? published[block.dataset.slideId || block.id]
    const stored = originals.get(block)
    if (draft === stored?.active) return
    const { heading, lead } = editorialCopyNodes(block)
    const optionalIntro = heading.closest("[data-draft-intro]")
    if (optionalIntro) optionalIntro.hidden = !draft?.copy
    const source = stored || { title: heading.innerHTML, lead: lead.innerHTML }
    source.active = draft
    originals.set(block, source)
    if (draft?.copy) {
      const [title, body] = draft.copy
      if (heading.matches(".ed-title") && title.includes("|")) {
        const [first, second] = title.split("|")
        heading.replaceChildren(element("span", first), " ", element("em", second))
      } else heading.textContent = title
      lead.textContent = body
    } else {
      heading.innerHTML = source.title
      lead.innerHTML = source.lead
    }
    lead.hidden = !lead.textContent.trim()
    block.querySelector(".draft-evidence")?.remove()
    delete block.dataset.revealed
    const format = draft?.format || "original"
    block.dataset.treatment = format
    if (format !== "original") {
      const panel = document.createElement("aside")
      panel.className = "draft-evidence"
      panel.setAttribute("aria-label", format === "case" ? "Worked example" : "Walkthrough")
      panel.append(
        element("p", `${format === "case" ? "Worked example" : "Walkthrough"} / ${draft.label}`, "evidence-label"),
      )
      if (format === "guide") {
        const list = document.createElement("ol")
        list.append(...draft.steps.map((step) => element("li", step)))
        panel.append(list)
      } else {
        const reveal = element("button", "Show full block")
        reveal.type = "button"
        reveal.setAttribute("aria-expanded", "false")
        reveal.addEventListener("click", () => {
          const expanded = block.toggleAttribute("data-revealed")
          reveal.textContent = expanded ? "Hide full block" : "Show full block"
          reveal.setAttribute("aria-expanded", String(expanded))
          fit?.()
        })
        panel.append(element("p", draft.example, "case-text"), reveal)
      }
      const spread = block.querySelector(".ed-spread")
      if (spread) spread.append(panel)
      else block.querySelector(".sec-head, .ps-head").after(panel)
    }
    fit?.()
  }
})()

window.initContentPreview = function ({ slides, go, fit }) {
  const root = document.documentElement
  root.classList.add("lab-preview")
  const origin = location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
  const send = (data) => parent.postMessage(data, origin)
  const sections = Array.from(document.querySelectorAll("main#top > section"))
  const drafts = new Map()
  let active = ""
  let navigation = 0
  let navigating = false
  const targets = sections.map((block) => {
    const { heading, lead } = editorialCopyNodes(block)
    return {
      id: block.id,
      sourceId: block.dataset.slideId,
      name: block.getAttribute("aria-label") || block.querySelector(".sec-num").textContent.trim(),
      title: heading.children.length
        ? Array.from(heading.children, (el) => el.textContent).join("|")
        : heading.textContent,
      lead: lead.textContent,
    }
  })
  slides.forEach((slide, i) => {
    const cue = document.createElement("div")
    cue.innerHTML = slide.cue
    targets.push({ id: slide.id, name: slide.chapter, slide: i + 1, title: slide.title, lead: cue.textContent })
  })
  function apply(id) {
    const block = document.getElementById(id)
    if (block) renderEditorialBlock(block, drafts.get(id), fit)
  }
  function report(id) {
    if (navigating || id === active) return
    active = id
    send({ kind: "loom:at", id, navigation })
  }
  function currentSection() {
    if (scrollY > 0 && scrollY + innerHeight >= document.scrollingElement.scrollHeight - 1) return sections.at(-1)
    const top = document.querySelector(".nav").offsetHeight + 40
    return sections.findLast((section) => section.getBoundingClientRect().top <= top) || sections[0]
  }
  let scrollFrame
  addEventListener(
    "scroll",
    () => {
      cancelAnimationFrame(scrollFrame)
      scrollFrame = requestAnimationFrame(() => {
        if (!root.classList.contains("presenting")) report(currentSection().id)
      })
    },
    { passive: true },
  )
  function focus(target) {
    navigating = true
    go(target.slide || 0)
    if (!target.slide) {
      if (target.id === "intro") scrollTo({ top: 0, behavior: "instant" })
      else document.getElementById(target.id).scrollIntoView({ block: "start", behavior: "instant" })
    }
    navigating = false
    report(target.id)
  }
  addEventListener("message", ({ source, origin: from, data }) => {
    if (source !== parent || (origin !== "*" && from !== origin)) return
    const target = targets.find((item) => item.id === data?.id)
    if (!target) return
    if (data.kind === "loom:focus") {
      navigation = data.navigation
      return focus(target)
    }
    if (data.kind !== "loom:draft") return
    const draft = data.draft
    if (!draft) drafts.delete(target.id)
    else {
      if (
        !["original", "guide", "case"].includes(draft.format) ||
        !Array.isArray(draft.steps) ||
        !draft.steps.every((s) => typeof s === "string") ||
        (draft.copy !== null &&
          !(Array.isArray(draft.copy) && draft.copy.length === 2 && draft.copy.every((s) => typeof s === "string")))
      )
        return
      drafts.set(target.id, draft)
    }
    apply(target.id)
  })
  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="https://"]')
    if (link) {
      link.target = "_blank"
      link.rel = "noopener"
    }
  })
  send({ kind: "loom:ready", targets })
  return {
    reveal(id) {
      document.getElementById(id)?.querySelector('.draft-evidence button[aria-expanded="false"]')?.click()
    },
    slideChanged(number) {
      if (!number) return report(currentSection().id)
      const id = slides[number - 1].id
      apply(id)
      report(id)
    },
  }
}
