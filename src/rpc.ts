import { Rpc } from "@opencode/plugin/rpc"

export type GitState = {
  directory: string
  /** The checked-out branch; absent when HEAD is detached. */
  branch?: string
  /** Commits on the upstream branch that are not local; absent without an upstream. */
  behind?: number
  /** Local commits that are not on the upstream branch; absent without an upstream. */
  ahead?: number
  /** Changed, added, deleted and untracked files in the working copy. */
  changes: number
  /** git's file watcher (core.fsmonitor) is on, so status is cheap enough to check often. */
  watched: boolean
}

export type GitBranch = {
  name: string
  remote: boolean
  /** Worktree that has this local branch checked out. */
  worktree?: string
}

export type GitResult = { ok: boolean; output: string }

/** A changed file. Status letters follow git: M modified, A added, D deleted, R renamed, C copied, U conflicted. */
export type ChangedFile = {
  path: string
  /** The path before a staged rename or copy. */
  oldPath?: string
  /** Change between HEAD and the index; absent when nothing is staged. */
  staged?: string
  /** Change between the index and the working copy; "?" for an untracked file; absent when nothing is unstaged. */
  unstaged?: string
  stagedAdded: number
  stagedDeleted: number
  unstagedAdded: number
  unstagedDeleted: number
  binary: boolean
}

export type Changes = { branch?: string; files: ChangedFile[]; truncated: boolean }

/** "range" compares two commits, given as `from` and `to`. */
export type DiffMode = "unstaged" | "staged" | "all" | "range"

export type BranchCommit = { sha: string; subject: string; added: number; deleted: number }

/** Commits on the branch that `base` lacks, newest first; `from` is where the branch left `base`. */
export type BranchCommits = {
  base?: string
  from?: string
  head?: string
  commits: BranchCommit[]
  added: number
  deleted: number
}

export type FileDiff = { patch: string; binary: boolean; tooLarge: boolean }

const directory = { type: "string" } as const
const CHANGED_FILES = {
  type: "array",
  items: {
    type: "object",
    properties: {
      path: { type: "string" },
      oldPath: { type: "string" },
      staged: { type: "string" },
      unstaged: { type: "string" },
      stagedAdded: { type: "number" },
      stagedDeleted: { type: "number" },
      unstagedAdded: { type: "number" },
      unstagedDeleted: { type: "number" },
      binary: { type: "boolean" },
    },
    required: ["path", "stagedAdded", "stagedDeleted", "unstagedAdded", "unstagedDeleted", "binary"],
    additionalProperties: false,
  },
} as const
const runID = { type: "string" } as const

const result = {
  type: "object",
  properties: { ok: { type: "boolean" }, output: { type: "string" } },
  required: ["ok", "output"],
  additionalProperties: false,
} as const

// Kept from the plugin's first name: the app keys saved settings and panel tabs by the plugin id, which must match.
export const Loom = Rpc.define({
  id: "opencode-worktree-sidebar",
  methods: {
    gitState: {
      input: {
        type: "object",
        properties: { directories: { type: "array", items: { type: "string" } } },
        required: ["directories"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          states: {
            type: "array",
            items: {
              type: "object",
              properties: {
                directory: { type: "string" },
                branch: { type: "string" },
                behind: { type: "number" },
                ahead: { type: "number" },
                changes: { type: "number" },
                watched: { type: "boolean" },
              },
              required: ["directory", "changes", "watched"],
              additionalProperties: false,
            },
          },
        },
        required: ["states"],
        additionalProperties: false,
      },
    },
    gitBranches: {
      input: {
        type: "object",
        properties: { directory },
        required: ["directory"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          current: { type: "string" },
          branches: {
            type: "array",
            items: {
              type: "object",
              properties: { name: { type: "string" }, remote: { type: "boolean" }, worktree: { type: "string" } },
              required: ["name", "remote"],
              additionalProperties: false,
            },
          },
        },
        required: ["branches"],
        additionalProperties: false,
      },
    },
    gitChanges: {
      input: { type: "object", properties: { directory }, required: ["directory"], additionalProperties: false },
      output: {
        type: "object",
        properties: {
          branch: { type: "string" },
          truncated: { type: "boolean" },
          files: CHANGED_FILES,
        },
        required: ["files", "truncated"],
        additionalProperties: false,
      },
    },
    gitFileDiff: {
      input: {
        type: "object",
        properties: {
          directory,
          path: { type: "string" },
          oldPath: { type: "string" },
          mode: { type: "string", enum: ["unstaged", "staged", "all", "range"] },
          untracked: { type: "boolean" },
          from: { type: "string" },
          to: { type: "string" },
        },
        required: ["directory", "path", "mode", "untracked"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { patch: { type: "string" }, binary: { type: "boolean" }, tooLarge: { type: "boolean" } },
        required: ["patch", "binary", "tooLarge"],
        additionalProperties: false,
      },
    },
    gitCommits: {
      input: { type: "object", properties: { directory }, required: ["directory"], additionalProperties: false },
      output: {
        type: "object",
        properties: {
          base: { type: "string" },
          from: { type: "string" },
          head: { type: "string" },
          added: { type: "number" },
          deleted: { type: "number" },
          commits: {
            type: "array",
            items: {
              type: "object",
              properties: {
                sha: { type: "string" },
                subject: { type: "string" },
                added: { type: "number" },
                deleted: { type: "number" },
              },
              required: ["sha", "subject", "added", "deleted"],
              additionalProperties: false,
            },
          },
        },
        required: ["commits", "added", "deleted"],
        additionalProperties: false,
      },
    },
    gitRangeFiles: {
      input: {
        type: "object",
        properties: { directory, from: { type: "string" }, to: { type: "string" } },
        required: ["directory", "from", "to"],
        additionalProperties: false,
      },
      output: { type: "object", properties: { files: CHANGED_FILES }, required: ["files"], additionalProperties: false },
    },
    gitStage: {
      input: {
        type: "object",
        properties: { directory, paths: { type: "array", items: { type: "string" } } },
        required: ["directory", "paths"],
        additionalProperties: false,
      },
      output: result,
    },
    gitUnstage: {
      input: {
        type: "object",
        properties: { directory, paths: { type: "array", items: { type: "string" } } },
        required: ["directory", "paths"],
        additionalProperties: false,
      },
      output: result,
    },
    gitRevert: {
      input: {
        type: "object",
        properties: {
          directory,
          tracked: { type: "array", items: { type: "string" } },
          untracked: { type: "array", items: { type: "string" } },
        },
        required: ["directory", "tracked", "untracked"],
        additionalProperties: false,
      },
      output: result,
    },
    gitPull: {
      input: { type: "object", properties: { directory, runID }, required: ["directory", "runID"], additionalProperties: false },
      output: result,
    },
    gitPush: {
      input: { type: "object", properties: { directory, runID }, required: ["directory", "runID"], additionalProperties: false },
      output: result,
    },
    gitSwitch: {
      input: {
        type: "object",
        properties: { directory, runID, branch: { type: "string" }, remote: { type: "boolean" } },
        required: ["directory", "runID", "branch", "remote"],
        additionalProperties: false,
      },
      output: result,
    },
  },
  events: {
    // Sent after a stage, unstage or revert, so every window showing that folder refreshes.
    changed: {
      schema: {
        type: "object",
        properties: { directory: { type: "string" } },
        required: ["directory"],
        additionalProperties: false,
      },
    },
    output: {
      schema: {
        type: "object",
        properties: { runID: { type: "string" }, text: { type: "string" } },
        required: ["runID", "text"],
        additionalProperties: false,
      },
    },
  },
})
