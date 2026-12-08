/** The commit-message guidance Draft sends with the changes, unless the user replaced it in settings. */
export const DEFAULT_COMMIT_INSTRUCTIONS = [
  "Write a git commit message for the changes below.",
  "- Match the style of the recent commit subjects, if any are listed.",
  "- Write one subject line in the imperative mood, under 72 characters.",
  "- Add a short body only if the diff shows a reason for the change that the subject can't carry. Don't guess at reasons the diff doesn't show.",
  "- Your reply becomes the commit message as is, so reply with the message alone: no quotes, code fences or commentary, and no Co-authored-by or AI attribution lines.",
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
  { key: "changes.commit.fixPushPrompt", group: "changes", vars: ["branch"] },
  { key: "changes.commit.fixHookPrompt", group: "changes", vars: ["branch"] },
  { key: "text.polishPrompt", group: "changes", vars: [] },
  { key: "pr.askOnePrompt", group: "pr", vars: [] },
  { key: "pr.askAllPrompt", group: "pr", vars: ["count"] },
  { key: "pr.fixOnePrompt", group: "pr", vars: ["branch"] },
  { key: "pr.fixAllPrompt", group: "pr", vars: ["count", "branch"] },
  { key: "pr.askConvoPrompt", group: "pr", vars: [] },
  { key: "pr.fixConvoPrompt", group: "pr", vars: ["branch"] },
  { key: "pr.fixCiPrompt", group: "pr", vars: ["count", "branch"] },
  { key: "pr.fixConflictsPrompt", group: "pr", vars: ["branch", "base"] },
  { key: "pr.mergeBasePrompt", group: "pr", vars: ["branch", "base"] },
  { key: "git.fixPullPrompt", group: "git", vars: ["branch"] },
  { key: "git.fixPullStashedPrompt", group: "git", vars: ["branch", "stash"] },
  { key: "git.fixPullReapplyPrompt", group: "git", vars: ["branch", "stash"] },
  { key: "git.fixMergePrompt", group: "git", vars: ["branch", "base"] },
  { key: "git.fixMergeStashedPrompt", group: "git", vars: ["branch", "base", "stash"] },
  { key: "git.fixReapplyPrompt", group: "git", vars: ["branch", "base", "stash"] },
  { key: "git.fixRebasePrompt", group: "git", vars: ["branch", "base"] },
  { key: "git.fixRebaseStashedPrompt", group: "git", vars: ["branch", "base", "stash"] },
  { key: "git.fixRebaseReapplyPrompt", group: "git", vars: ["branch", "base", "stash"] },
  { key: "git.maintenancePrompt", group: "git", vars: ["repo"] },
  { key: "git.fixSwitchReapplyPrompt", group: "git", vars: ["branch", "stash"] },
] as const

export type PromptKey = (typeof EDITABLE_PROMPTS)[number]["key"]
export type PromptVars = Record<string, string | number>

/** Fills {{name}} placeholders; unknown ones are left as written. */
export const fillPrompt = (template: string, vars: PromptVars = {}) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match))
