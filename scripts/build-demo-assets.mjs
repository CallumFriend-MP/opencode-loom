import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises"

// Pages publishes docs/ alone, and the presentation must also work from a local file.
await mkdir("docs/desktop", { recursive: true })
for (const name of ["tree", "changes"]) {
  await copyFile(`src/${name}.css`, `docs/desktop/${name}.css`)
}

const symbols = []
const names = { "context-all": "ctx-all", "context-more": "ctx-more", "context-less": "ctx-less" }
for (const file of (await readdir("src/icons")).filter((f) => f.endsWith(".svg")).sort()) {
  const name = file.slice(0, -4)
  const svg = (await readFile(`src/icons/${file}`, "utf8")).trim()
  symbols.push(svg.replace("<svg ", `<symbol id="i-${names[name] ?? name}" `).replace("</svg>", "</symbol>"))
}
await writeFile(
  "docs/desktop/icons.js",
  `document.querySelector("#desktop-symbols").innerHTML = ${JSON.stringify(symbols.join("\n"))}\n`,
)

const gui = await readFile("src/gui.tsx", "utf8")
const strings = {}
for (const key of [
  "pr.fixCiPrompt",
  "pr.approveDescription",
  "pr.requestChangesDescription",
  "git.runningWarning",
  "changes.revertDescription",
  "prompts.context",
  "prompts.resetDescription",
]) {
  const literal = gui.match(new RegExp(`"${key.replaceAll(".", "\\.")}":\\s*("(?:\\\\.|[^"\\\\])*")`))?.[1]
  if (!literal) throw new Error(`Missing preview string: ${key}`)
  strings[key] = JSON.parse(literal)
}
await writeFile("docs/desktop/strings.js", `const desktopText = ${JSON.stringify(strings, null, 2)}\n`)
