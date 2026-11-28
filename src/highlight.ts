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
  bash, c, cpp, csharp, css, dockerfile, go, graphql, ini, java, javascript, json, kotlin, less, makefile, markdown,
  php, python, ruby, rust, scss, sql, swift, typescript, xml, yaml,
}
for (const [name, language] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, language)

const BY_EXTENSION: Record<string, keyof typeof LANGUAGES> = {
  ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript", tsp: "typescript",
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  json: "json", jsonc: "json", json5: "json",
  css: "css", scss: "scss", less: "less",
  html: "xml", htm: "xml", xml: "xml", svg: "xml", vue: "xml", svelte: "xml",
  md: "markdown", mdx: "markdown",
  yml: "yaml", yaml: "yaml",
  sh: "bash", bash: "bash", zsh: "bash",
  py: "python", go: "go", rs: "rust", sql: "sql", java: "java", kt: "kotlin", kts: "kotlin", swift: "swift",
  rb: "ruby", php: "php", c: "c", h: "c", cc: "cpp", cpp: "cpp", hpp: "cpp", cs: "csharp",
  graphql: "graphql", gql: "graphql", toml: "ini", ini: "ini", env: "ini",
}

const BY_NAME: Record<string, keyof typeof LANGUAGES> = { dockerfile: "dockerfile", makefile: "makefile" }

// Above this many lines highlighting costs more than it helps.
const MAX_LINES = 20_000

export function languageOf(path: string) {
  const name = path.split("/").pop()?.toLowerCase() ?? ""
  return BY_NAME[name] ?? BY_EXTENSION[name.split(".").pop() ?? ""]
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

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** HTML for each line of `lines`, highlighted as one text so multi-line tokens stay correct; escaped text when unknown. */
export function highlightLines(lines: readonly string[], language: string | undefined): string[] {
  if (!language || lines.length > MAX_LINES) return lines.map(escape)
  try {
    return splitLines(hljs.highlight(lines.join("\n"), { language, ignoreIllegals: true }).value)
  } catch {
    return lines.map(escape)
  }
}
