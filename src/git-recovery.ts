export function plainGitOutput(output: string): string {
  return output.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
}

export function canFixPush(output: string): boolean {
  return (
    /\((?:non-fast-forward|fetch first)\)|\b(?:has no upstream branch|no configured push destination|upstream branch of your current branch does not match)\b/i.test(
      output,
    ) || /\bpre-push (?:hook|script) failed\b/i.test(output)
  )
}

export function commitHookFailed(output: string): boolean {
  // Git has no distinct exit code for hook rejection; require output that identifies a failed hook.
  const text = plainGitOutput(output)
  return (
    /\b(?:pre-commit|(?:prepare-)?commit-msg) (?:hook|script) (?:failed|rejected)\b/i.test(text) ||
    /\.{2,}Failed[ \t]*\r?\n[ \t]*- hook id: \S/i.test(text) ||
    // A hook script that errors before reporting leaves only the shell's diagnostic, prefixed with its own path.
    /^[ \t]*\S*\/(?:pre-commit|(?:prepare-)?commit-msg):[ \t]/m.test(text)
  )
}
