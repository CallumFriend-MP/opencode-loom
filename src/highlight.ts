import type { BlendOp } from "./diff"
import hljs from "highlight.js/lib/core"
import bash from "highlight.js/lib/languages/bash"
import c from "highlight.js/lib/languages/c"
import cpp from "highlight.js/lib/languages/cpp"
import csharp from "highlight.js/lib/languages/csharp"
import css from "highlight.js/lib/languages/css"
import dockerfile from "highlight.js/lib/languages/dockerfile"
import go from "highlight.js/lib/languages/go"
import graphql from "highlight.js/lib/languages/graphql"
import ini from "highlight.js/lib/languages/ini"
import java from "highlight.js/lib/languages/java"
import javascript from "highlight.js/lib/languages/javascript"
import json from "highlight.js/lib/languages/json"
import kotlin from "highlight.js/lib/languages/kotlin"
import less from "highlight.js/lib/languages/less"
import makefile from "highlight.js/lib/languages/makefile"
import markdown from "highlight.js/lib/languages/markdown"
import php from "highlight.js/lib/languages/php"
import python from "highlight.js/lib/languages/python"
import ruby from "highlight.js/lib/languages/ruby"
import rust from "highlight.js/lib/languages/rust"
import scss from "highlight.js/lib/languages/scss"
import sql from "highlight.js/lib/languages/sql"
import swift from "highlight.js/lib/languages/swift"
import typescript from "highlight.js/lib/languages/typescript"
import xml from "highlight.js/lib/languages/xml"
import yaml from "highlight.js/lib/languages/yaml"

const LANGUAGES = {
  bash,
  c,
  cpp,
  csharp,
  css,
  dockerfile,
  go,
  graphql,
  ini,
  java,
  javascript,
  json,
  kotlin,
  less,
  makefile,
  markdown,
  php,
  python,
  ruby,
  rust,
  scss,
  sql,
  swift,
  typescript,
  xml,
  yaml,
}
for (const [name, language] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, language)

const BY_EXTENSION: Record<string, keyof typeof LANGUAGES> = {
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsp: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  jsonc: "json",
  json5: "json",
  css: "css",
  scss: "scss",
  less: "less",
  html: "xml",
  htm: "xml",
  xml: "xml",
  svg: "xml",
  vue: "xml",
  svelte: "xml",
  md: "markdown",
  mdx: "markdown",
  yml: "yaml",
  yaml: "yaml",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  py: "python",
  go: "go",
  rs: "rust",
  sql: "sql",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  swift: "swift",
  rb: "ruby",
  php: "php",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  hpp: "cpp",
  cs: "csharp",
  graphql: "graphql",
  gql: "graphql",
  toml: "ini",
  ini: "ini",
  env: "ini",
}

const BY_NAME: Record<string, keyof typeof LANGUAGES> = { dockerfile: "dockerfile", makefile: "makefile" }

// Above these limits highlight.js stalls the UI thread (especially on minified bundles), so render plain text instead.
const MAX_HIGHLIGHT_LINES = 5_000
const MAX_HIGHLIGHT_CHARS = 250_000
const MAX_LINE_LENGTH = 2_000

export function languageOf(path: string) {
  const name = path.split("/").pop()?.toLowerCase() ?? ""
  return BY_NAME[name] ?? BY_EXTENSION[name.split(".").pop() ?? ""]
}

export function shouldSkipHighlight(lines: readonly string[]): boolean {
  if (lines.length > MAX_HIGHLIGHT_LINES) return true
  let total = 0
  for (const line of lines) {
    if (line.length > MAX_LINE_LENGTH) return true
    total += line.length
    if (total > MAX_HIGHLIGHT_CHARS) return true
  }
  return false
}

// hljs returns one HTML string whose spans can cross newlines; each line needs its open spans closed and reopened.
const splitLines = (html: string) => {
  const lines: string[] = []
  const open: string[] = []
  let line = ""
  for (const token of html.match(/<span[^>]*>|<\/span>|[^<]+/g) ?? []) {
    if (token.startsWith("<span")) {
      open.push(token)
      line += token
    } else if (token === "</span>") {
      open.pop()
      line += token
    } else {
      const parts = token.split("\n")
      parts.forEach((part, index) => {
        if (index > 0) {
          lines.push(line + "</span>".repeat(open.length))
          line = open.join("")
        }
        line += part
      })
    }
  }
  lines.push(line)
  return lines
}

export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** HTML for each line of `lines`, highlighted as one text so multi-line tokens stay correct; escaped text when unknown or oversized. */
export function highlightLines(lines: readonly string[], language: string | undefined): string[] {
  if (!language || lines.length === 0 || shouldSkipHighlight(lines)) return lines.map(escapeHtml)
  try {
    return splitLines(hljs.highlight(lines.join("\n"), { language, ignoreIllegals: true }).value)
  } catch {
    return lines.map(escapeHtml)
  }
}

const HTML_TOKEN = /<[^>]+>|&(?:#\d+|#x[\da-fA-F]+|[a-zA-Z]+);|[^<&]/g

/** Wraps leading 2-space or tab indent steps in `<span class="wcp-ig">` without changing copied text. */
export function addIndentGuides(html: string, text: string): string {
  let lead = 0
  while (lead < text.length && (text[lead] === " " || text[lead] === "\t")) lead++
  if (lead < 2 && text[0] !== "\t") return html
  const tokens = html.match(HTML_TOKEN) ?? []
  let out = ""
  let pos = 0
  let spaceBuf = ""
  const flushSpaces = () => {
    if (!spaceBuf) return
    out += spaceBuf
    spaceBuf = ""
  }
  for (const token of tokens) {
    if (pos >= lead) {
      flushSpaces()
      out += token
      continue
    }
    if (token.startsWith("<")) {
      flushSpaces()
      out += token
      continue
    }
    if (token === "\t") {
      flushSpaces()
      out += '<span class="wcp-ig">\t</span>'
    } else if (token === " ") {
      spaceBuf += " "
      if (spaceBuf.length === 2) {
        out += '<span class="wcp-ig">  </span>'
        spaceBuf = ""
      }
    } else {
      flushSpaces()
      out += token
    }
    pos++
  }
  flushSpaces()
  return out
}

const wrapWsToken = (token: string) =>
  token === " " ? '<span class="wcp-ws-sp"> </span>' : token === "\t" ? '<span class="wcp-ws-tab">\t</span>' : token

/** Wraps plain-text character ranges in `<mark>` while keeping existing syntax `<span>` tags balanced. */
export function markHtmlRanges(
  html: string,
  ranges: readonly (readonly [number, number])[],
  className: string,
  plainText?: string,
): string {
  if (ranges.length === 0 || !html) return html
  const openTag = `<mark class="${className}">`
  const wsRange = ranges.map(([s, e]) => (plainText ? plainText.slice(s, e).trim().length === 0 : false))
  let out = ""
  let pos = 0
  let rangeIndex = 0
  let inMark = false
  const tokens = html.match(HTML_TOKEN) ?? []
  for (const token of tokens) {
    if (token.startsWith("<")) {
      if (inMark) {
        out += "</mark>"
        inMark = false
      }
      out += token
      continue
    }
    while (rangeIndex < ranges.length && pos >= ranges[rangeIndex][1]) rangeIndex++
    const want = rangeIndex < ranges.length && pos >= ranges[rangeIndex][0] && pos < ranges[rangeIndex][1]
    if (want && !inMark) {
      out += openTag
      inMark = true
    } else if (!want && inMark) {
      out += "</mark>"
      inMark = false
    }
    out += want && wsRange[rangeIndex] ? wrapWsToken(token) : token
    pos++
  }
  if (inMark) out += "</mark>"
  return out
}

/** Extracts a span-balanced slice of highlighted HTML covering plain-text offsets `[start, end)`. */
const sliceHtmlRange = (html: string, start: number, end: number): string => {
  if (start >= end || !html) return ""
  const open: string[] = []
  let out = ""
  let pos = 0
  let started = false
  for (const token of html.match(HTML_TOKEN) ?? []) {
    if (token.startsWith("<span")) {
      open.push(token)
      if (started) out += token
      continue
    }
    if (token === "</span>") {
      open.pop()
      if (started) out += token
      continue
    }
    if (token.startsWith("<")) continue
    if (pos >= start && pos < end) {
      if (!started) {
        out += open.join("")
        started = true
      }
      out += token
    }
    pos++
    if (pos >= end) break
  }
  if (started && open.length > 0) out += "</span>".repeat(open.length)
  return out
}

/** Combines syntax-highlighted old and new lines into a single blended HTML line using token edit ops. */
export function blendHtmlPair(
  oldHtml: string,
  newHtml: string,
  oldText: string,
  newText: string,
  ops: readonly BlendOp[],
): string {
  let out = ""
  for (const op of ops) {
    if (op.kind === "eq") {
      out += sliceHtmlRange(newHtml, op.start, op.end)
    } else if (op.kind === "del") {
      const raw = oldText.slice(op.start, op.end)
      const content =
        raw.trim().length === 0 ? [...raw].map(wrapWsToken).join("") : sliceHtmlRange(oldHtml, op.start, op.end)
      out += `<del class="wcp-wd-del wcp-wd-strike">${content}</del>`
    } else {
      const raw = newText.slice(op.start, op.end)
      const content =
        raw.trim().length === 0 ? [...raw].map(wrapWsToken).join("") : sliceHtmlRange(newHtml, op.start, op.end)
      out += `<mark class="wcp-wd-add">${content}</mark>`
    }
  }
  return addIndentGuides(out, newText)
}

export function plainBlendedLine(oldText: string, newText: string, ops: readonly BlendOp[]): string {
  return blendHtmlPair(escapeHtml(oldText), escapeHtml(newText), oldText, newText, ops)
}

/** Escapes a single diff line and applies optional intra-line word diff marks + indent guides without running hljs. */
export function plainDiffLine(
  line: { kind: "context" | "add" | "del"; text: string },
  ranges: readonly (readonly [number, number])[] | undefined,
): string {
  const escaped = escapeHtml(line.text)
  const marked =
    ranges && ranges.length > 0
      ? markHtmlRanges(escaped, ranges, line.kind === "del" ? "wcp-wd-del" : "wcp-wd-add", line.text)
      : escaped
  return addIndentGuides(marked, line.text)
}

/** Highlights a contiguous slice `[from, to)` of a diff, splitting old/new sides so each side tokenizes cleanly. */
export function highlightDiffSlice(
  all: readonly { kind: "context" | "add" | "del"; text: string }[],
  from: number,
  to: number,
  language: string | undefined,
  inline: ReadonlyMap<number, readonly (readonly [number, number])[]>,
  blended?: ReadonlyMap<number, { delIndex: number; addIndex: number; ops: readonly BlendOp[] }>,
): { lines: Map<number, string>; blended: Map<number, string> } {
  const result = new Map<number, string>()
  const blendedResult = new Map<number, string>()
  if (from >= to) return { lines: result, blended: blendedResult }
  const oldTexts: string[] = []
  const newTexts: string[] = []
  for (let i = from; i < to; i++) {
    const line = all[i]
    if (line.kind !== "add") oldTexts.push(line.text)
    if (line.kind !== "del") newTexts.push(line.text)
  }
  const oldHtml = highlightLines(oldTexts, language)
  const newHtml = highlightLines(newTexts, language)
  const rawByIndex = new Map<number, string>()
  let oldIndex = 0
  let newIndex = 0
  for (let i = from; i < to; i++) {
    const line = all[i]
    let raw: string
    if (line.kind === "del") raw = oldHtml[oldIndex++] ?? ""
    else {
      raw = newHtml[newIndex++] ?? ""
      if (line.kind === "context") oldIndex++
    }
    rawByIndex.set(i, raw)
    const ranges = inline.get(i)
    const marked = ranges
      ? markHtmlRanges(raw, ranges, line.kind === "del" ? "wcp-wd-del" : "wcp-wd-add", line.text)
      : raw
    result.set(i, addIndentGuides(marked, line.text))
  }
  if (blended) {
    for (let i = from; i < to; i++) {
      const pair = blended.get(i)
      if (!pair) continue
      const oRaw = rawByIndex.get(pair.delIndex)
      const nRaw = rawByIndex.get(pair.addIndex)
      if (oRaw !== undefined && nRaw !== undefined) {
        blendedResult.set(
          pair.delIndex,
          blendHtmlPair(oRaw, nRaw, all[pair.delIndex].text, all[pair.addIndex].text, pair.ops),
        )
      }
    }
  }
  return { lines: result, blended: blendedResult }
}
