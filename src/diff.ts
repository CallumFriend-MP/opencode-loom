// Unchanged lines kept around each change; longer unchanged stretches collapse into a bar.
const CONTEXT_LINES = 3

export type DiffLine = { kind: "context" | "add" | "del"; text: string; old?: number; new?: number }

/** Lines of a unified diff with their old and new line numbers; file headers and hunk markers are dropped. */
export function parsePatch(patch: string): DiffLine[] {
  const lines: DiffLine[] = []
  let old = 0
  let next = 0
  let inHunk = false
  for (const text of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text)
    if (hunk) {
      old = Number(hunk[1])
      next = Number(hunk[2])
      inHunk = true
      continue
    }
    if (!inHunk || text.startsWith("\\")) continue
    if (text.startsWith("+")) lines.push({ kind: "add", text: text.slice(1), new: next++ })
    else if (text.startsWith("-")) lines.push({ kind: "del", text: text.slice(1), old: old++ })
    else if (text.startsWith(" ")) lines.push({ kind: "context", text: text.slice(1), old: old++, new: next++ })
  }
  return lines
}

export type Block = { kind: "lines"; from: number; to: number } | { kind: "gap"; id: number; from: number; to: number }

/** Splits diff lines into visible runs and collapsible gaps of unchanged lines. */
export function blocksOf(lines: readonly DiffLine[]): Block[] {
  const blocks: Block[] = []
  let start = 0
  let id = 0
  while (start < lines.length) {
    if (lines[start].kind !== "context") {
      let end = start
      while (end < lines.length && lines[end].kind !== "context") end++
      blocks.push({ kind: "lines", from: start, to: end })
      start = end
      continue
    }
    let end = start
    while (end < lines.length && lines[end].kind === "context") end++
    const keepBefore = start === 0 ? 0 : CONTEXT_LINES
    const keepAfter = end === lines.length ? 0 : CONTEXT_LINES
    if (end - start > keepBefore + keepAfter + 1) {
      if (keepBefore) blocks.push({ kind: "lines", from: start, to: start + keepBefore })
      blocks.push({ kind: "gap", id: id++, from: start + keepBefore, to: end - keepAfter })
      if (keepAfter) blocks.push({ kind: "lines", from: end - keepAfter, to: end })
    } else blocks.push({ kind: "lines", from: start, to: end })
    start = end
  }
  return blocks
}
