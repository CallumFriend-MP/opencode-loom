/** The commit-message guidance Draft sends with the changes, unless the user replaced it in settings. */
export const DEFAULT_COMMIT_INSTRUCTIONS = [
  "Write a concise git commit message for the changes below.",
  "Rules:",
  "- Match the style and tone of the recent commit subjects when provided.",
  "- Keep it to one imperative subject line (under 72 characters) unless a short 1–2 line body is needed to explain a non-obvious reason.",
  "- Output ONLY the raw commit message text: no markdown fences, no surrounding quotes, no preamble, and no Co-authored-by or AI attribution.",
].join("\n")

/**
 * Prompts behind the agent actions that settings can replace, keyed by the i18n key holding each default. `vars` lists
 * the {{placeholders}} the action fills in. The context each action attaches (code, threads, check logs) isn't part
 * of the prompt and is always sent.
 */
export const EDITABLE_PROMPTS = [
  { key: "changes.explainPrompt", group: "changes", vars: [] },
  { key: "changes.explainLinesPrompt", group: "changes", vars: [] },
  { key: "changes.commitDraftPrompt", group: "changes", vars: [] },
  { key: "pr.askOnePrompt", group: "pr", vars: [] },
  { key: "pr.askAllPrompt", group: "pr", vars: ["count"] },
  { key: "pr.fixOnePrompt", group: "pr", vars: ["branch"] },
  { key: "pr.fixAllPrompt", group: "pr", vars: ["count", "branch"] },
  { key: "pr.askConvoPrompt", group: "pr", vars: [] },
  { key: "pr.fixConvoPrompt", group: "pr", vars: ["branch"] },
  { key: "pr.fixCiPrompt", group: "pr", vars: ["count", "branch"] },
  { key: "pr.fixConflictsPrompt", group: "pr", vars: ["branch", "base"] },
] as const

export type PromptKey = (typeof EDITABLE_PROMPTS)[number]["key"]
export type PromptVars = Record<string, string | number>

/** Fills {{name}} placeholders; unknown ones are left as written. */
export const fillPrompt = (template: string, vars: PromptVars = {}) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match))
