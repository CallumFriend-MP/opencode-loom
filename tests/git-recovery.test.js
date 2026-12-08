import { expect, test } from "bun:test"
import { canFixPush, commitHookFailed, plainGitOutput } from "../src/git-recovery.ts"

test("offers push recovery for divergence, upstream issues, and failed local hooks", () => {
  expect(canFixPush(" ! [rejected] feature -> feature (fetch first)")).toBe(true)
  expect(canFixPush(" ! [rejected] feature -> feature (non-fast-forward)")).toBe(true)
  expect(canFixPush("fatal: The current branch feature has no upstream branch.")).toBe(true)
  expect(canFixPush("husky - pre-push script failed (code 1)")).toBe(true)
})

test("leaves push authentication and network failures as diagnostics", () => {
  expect(canFixPush("fatal: Authentication failed for 'https://example.invalid/repo.git'")).toBe(false)
  expect(canFixPush("ssh: Could not resolve hostname example.invalid: Name or service not known")).toBe(false)
})

test("recognizes explicitly reported commit hook failures, including colored output", () => {
  expect(commitHookFailed("error: pre-commit hook failed")).toBe(true)
  expect(commitHookFailed("husky - commit-msg script failed (code 1)")).toBe(true)
  expect(commitHookFailed("Check YAML........\x1b[31mFailed\x1b[0m\r\n- hook id: check-yaml")).toBe(true)
})

test("recognizes a hook script that crashes before reporting a failure", () => {
  expect(commitHookFailed(".husky/pre-commit: line 2: .husky/_/husky.sh: No such file or directory")).toBe(true)
  expect(commitHookFailed(".git/hooks/commit-msg: 3: lint: not found")).toBe(true)
  expect(commitHookFailed("hint: The '.husky/pre-commit' hook was ignored because it's not set as executable.")).toBe(
    false,
  )
})

test("does not mistake general commit errors or a passing hook for a hook failure", () => {
  expect(commitHookFailed("nothing to commit, working tree clean")).toBe(false)
  expect(commitHookFailed("Check YAML........Passed\n- hook id: check-yaml\nerror: gpg failed to sign the data")).toBe(
    false,
  )
})

test("removes terminal formatting from recovery text while keeping the output", () => {
  expect(plainGitOutput("\x1b[31mCommit rejected\x1b[0m\n\x1b[KCheck the subject")).toBe(
    "Commit rejected\nCheck the subject",
  )
})
