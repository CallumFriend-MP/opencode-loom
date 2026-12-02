window.mountSessionWeave = function (host) {
  const sessions = [
    {
      state: "Waiting",
      title: "Webhook retries",
      branch: "feat/partial-refunds",
      detail: "A subagent needs permission. Its worktree gets the amber mark, even when folded.",
    },
    {
      state: "Running",
      title: "Round sub-cent deltas",
      branch: "fix/fx-rounding",
      detail: "The run handed off to a subagent. The timer keeps counting.",
    },
    {
      state: "Unread",
      title: "Flaky ledger test",
      branch: "feat/partial-refunds",
      detail: "The run finished while you were in another checkout. Its dot stays until you open it.",
    },
  ]
  const routes = [
    "M-8 72 H68 C160 72 160 178 253 178 S369 57 467 57 H514",
    "M-8 118 H58 C153 118 177 43 249 43 S372 124 452 124 H514",
    "M-8 166 H72 C140 166 164 107 242 107 S354 183 449 183 H514",
  ]
  // The backing stroke breaks the lower strands at each crossing.
  const ribbons = routes.map((route, i) => {
    const strands = Array.from(
      { length: 13 },
      (_, n) => `<path d="${route}" transform="translate(0 ${(n - 6) * 2.6})"/>`,
    )
    return `<g class="ed-ribbon lane-${i}"><path class="ed-backing" d="${route}"/>${strands.join("")}</g>`
  })
  const ends = [57, 124, 183].map(
    (y, i) => `<g class="lane-${i}"><circle cx="516" cy="${y}" r="4"/><text x="531" y="${y + 4}">0${i + 1}</text></g>`,
  )
  const art = `<figcaption><span><b>Fig. 01</b> / Session weave</span><span aria-hidden="true">L—01</span></figcaption>
    <div class="ed-plot"><svg viewBox="0 0 560 224" class="ed-drawing" aria-hidden="true">${ribbons.join("")}${ends.join("")}</svg></div>`
  const choices = sessions.map(
    (session, i) =>
      `<button data-lane="${i}" aria-pressed="${i === 0}"><span>0${i + 1}</span> ${session.state}</button>`,
  )
  host.innerHTML = `<figure class="ed-figure" data-active-lane="0">${art}
    <div class="ed-choices" role="group" aria-label="Inspect a session state">${choices.join("")}</div>
    <div class="ed-readout" aria-live="polite"><svg class="ic"><use href="#i-branch"/></svg><span><b>${sessions[0].title}</b><small>${sessions[0].branch}</small><span class="ed-detail">${sessions[0].detail}</span></span></div></figure>`
  host.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-lane]")
    if (!choice) return
    host.querySelector("figure").dataset.activeLane = choice.dataset.lane
    for (const button of host.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button === choice))
    const session = sessions[Number(choice.dataset.lane)]
    host.querySelector(".ed-readout b").textContent = session.title
    host.querySelector(".ed-readout small").textContent = session.branch
    host.querySelector(".ed-detail").textContent = session.detail
  })
}
