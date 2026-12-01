# Loom for OpenCode

[![Works with OpenCode](https://opencode.ai/brand/badges/opencode-works-with-a-dark-20.svg)](https://opencode.ai)

**Every agent, every worktree, one sidebar.**

Loom is a plugin for OpenCode Desktop that replaces its session list. OpenCode shows sessions as a flat list with a letter for each project, so every worktree of a repo looks the same. With Loom, each git worktree becomes a folder showing its branch, pull request and git counts, and sessions sit under the folder they run in, so ten agents on five branches stay easy to read.

**See it live: [koskokos2.github.io/opencode-loom](https://koskokos2.github.io/opencode-loom/)**. The site has working demos of everything below and a presentation mode.

## Sidebar

- **See which agent needs you.** Each session shows its state. A collapsed folder shows its most urgent marker: waiting first, then running, then unread.

  | Marker | Means |
  | --- | --- |
  | Amber `!` | Waiting for a permission or an answer, from the session or one of its subagents |
  | Spinner with `1m 05s` | Running, timed through subagent handoffs and queued prompts |
  | Dot, bold title | A run finished and nobody has opened it yet, or you marked it unread |

- **Click the counts.** ↓ pulls, ↑ pushes and ✱ opens that worktree's changes. Loom runs plain `git pull` and `git push`, so your own git config applies.
- **Pin in two places.** Pin a session to the top of its folder, outside the five-row limit, or pin it globally into a Pinned section above every folder.
- **See the PR at a glance.** A PR icon appears before the branch: grey for a draft, green when open, purple once merged. Click it to open that pull request beside the session.
- **Git from the folder menu.** Right-click a folder for **Changes**, **Pull**, **Push**, **Switch branch** and **Hide folder**. Close the progress window and git keeps running in the background. git never waits for a password, and each action stops after five minutes.

Right-click a session for **Mark as unread**, **Rename**, **Fork**, **Changes**, **Pin**, **Pin globally** and **Archive**.

## Settings

The display options in **Settings › Loom** apply as soon as you change them.

| Setting | Default | Effect |
| --- | --- | --- |
| Session list | Grouped by folder | Or **All sessions, most recent first**: one list with each session's folder name at the end of the row |
| Show branch under folders | On | The folder's current branch, under its name |
| Show git counts under folders | On | The ↓ ↑ ✱ counts next to the branch |
| Show last activity time | On | Times such as `5m` or `2h`. Running timers, waiting marks and unread dots always show |
| Folder name size | 14px | 13–18px |
| Folder order | Alphabetical | Or most recent activity first |
| Sessions per folder | 5 | 3, 5, 10 or 20 before **Show more** |

The same page also covers: showing Loom in the left sidebar, scrolling long names on hover, what happens after creating or archiving a session, model aliases, which tab the pop-up opens on, Shift+Tab, background fetch, and hidden folders.

## Git changes

Review what the agent changed, file by file. The **Git changes** panel opens beside the conversation and is laid out like Cursor's Changes view. Open it with **Changes** or ✱.

- **Four views.** **Unstaged**, **Staged**, **Uncommitted**, or **Commits**. Commits shows every commit since the branch left its base, or one commit at a time, read-only.
- **Stage from the file tree.** Check a file or a folder to stage it. A dash means it's partly staged.
- **Discard only what's unstaged.** Discard asks first and uses `git restore --worktree` or `git clean -f` on the listed paths only. Staged work and ignored files are never touched.
- **Room to read.** Expand hides the conversation so the diff gets the full width. Drag to resize the file list. The panel refreshes every five seconds while it's on screen.

## Pull requests

Review comments go straight to your agent. Open a pull request from the pop-up's **PRs** tab, and its unresolved threads appear in a side panel on a session in the PR's worktree.

- **Ask agent** sends the thread to the agent as a quote with the PR, file, line and every comment. The agent explains each comment, judges whether it's valid and suggests options, without changing code.
- **Fix** has the agent make the smallest fix on the PR's branch, run the checks, commit and push, then reply as you and resolve the thread. If it disagrees with a comment, it explains instead.
- **New is marked new.** While the panel is on screen, Loom checks GitHub every 30 seconds. Threads and replies that arrive after you opened the PR get a **New** badge; **Mark as seen** clears them.
- **The branch is checked.** If the folder isn't on the PR's branch, an amber note says so, with a **Switch branch** button next to it.

## Keyboard

<kbd>⌘⇧E</kbd> opens the Sessions pop-up from anywhere, and <kbd>⇧⇥</kbd> opens it from the message box. On Windows and Linux, use Ctrl in place of ⌘.

| Tab | Shows |
| --- | --- |
| All | The same list as the sidebar |
| Active | Only sessions that are waiting for you, running or unread, with a count on the tab |
| New | Every folder, most recently active first. Pick one to start a session there, reusing an empty session if the folder has one |
| PRs | Your open and draft pull requests across the GitHub repos behind your folders, with review state, unresolved threads and checks |

In the pop-up: <kbd>⇥</kbd> switches tab, <kbd>↑</kbd> <kbd>↓</kbd> move, <kbd>↵</kbd> opens, <kbd>⌘F</kbd> searches and <kbd>esc</kbd> goes back or closes.

**Model aliases** name the setups you use, such as *Review* or *Coding*, each with a model and a reasoning level. With **After creating a session** set to **Pick a model alias**, a new session starts by asking which one to use.

## Details

- **No pile of empty drafts.** The **+** on a folder reopens an unused session there instead of creating another.
- **Fork from any prompt.** The new session keeps the history before that prompt and puts its text back in the message box.
- **Archive with Undo.** Archiving the open session takes you back to the one you had open before, even when you archive with OpenCode's own shortcut.
- **Hide folders you don't use.** A hidden folder leaves the tree and the git checks. Bring it back from **Settings › Loom**.
- **Open in your editor.** Pick an app under **Settings › Loom › Open folder in** (such as Cursor, VS Code, Zed, a terminal or Finder) to add **Open in…** to each folder's right-click menu.
- **Long names stay readable.** Long folder and branch names are shortened in the middle. Hover a cut-off name and it scrolls to show the rest.
- **Counts that stay current.** Each repo is fetched every three minutes while OpenCode is focused, the way VS Code's autofetch works. Worktrees of a repo share one fetch. Loom never pulls, pushes or prunes on its own.
- **Never blocks your git.** Status is read without taking git's lock.
- **Falls back cleanly.** OpenCode has no supported way for plugins to add to the left sidebar, so Loom attaches to the app's markup. If an OpenCode update changes it, the built-in list comes back with a notice, and <kbd>⌘⇧E</kbd> keeps working.

## Install

1. Clone the repo and install its dependencies:

   ```sh
   git clone https://github.com/koskokos2/opencode-loom.git
   cd opencode-loom
   bun install
   ```

2. Add the folder to `~/.config/opencode/opencode.jsonc`:

   ```jsonc
   {
     "plugins": ["/absolute/path/to/opencode-loom"],
   }
   ```

OpenCode picks it up without a restart. Press <kbd>⌘⇧E</kbd> to open the pop-up.

| Requirement | Status | Notes |
| --- | --- | --- |
| OpenCode Desktop | Required | Works with the app's built-in local server. Sessions on other servers you've added aren't listed. |
| git on your PATH | Required | For branches, git counts, the Git changes panel and background fetch. |
| GitHub CLI (`gh`), signed in | Optional | Only for the PRs tab and the pull request panel. Covers repos whose `origin` is on github.com; GitHub Enterprise isn't supported yet. |
| Platform | macOS tested | Shortcuts use Ctrl in place of ⌘ on Windows and Linux. So far Loom has only been used on macOS. |

## Good to know

- **OpenCode has its own layouts too.** Under **Settings › Experimental**, OpenCode can group sessions by project or sort them by status in an Inbox. A project covers the whole repo, so its worktrees share one group. Loom goes a level deeper: each worktree gets its own folder with its branch, pull request and git counts, and the counts are buttons.
- **Turn it off without uninstalling.** Switch off **Show in left sidebar** in **Settings › Loom** and OpenCode's own list comes back, in whichever layout you picked. The ⌘⇧E pop-up keeps working.
- **Pins and marks are stored by Loom.** Pins, unread marks, hidden and collapsed folders and Loom's settings survive restarts. OpenCode's built-in list doesn't see them.
- **Only git and gh talk to the network.** Loom runs your local git and GitHub CLI with your existing credentials. It has no account, server or analytics of its own.
- **Faster refreshes on big repos.** Folders refresh every 60 seconds, or every 10 seconds with git's file watcher on. Run this once in each repo's main checkout (worktrees share the setting), then run `git status` once in each worktree so the watcher saves its first snapshot:

  ```sh
  git config core.fsmonitor true
  git config core.untrackedCache true
  ```

## Development

- The built desktop part, `dist/gui-experimental.cjs`, is committed. Run `bun run build` after changing the plugin and commit the rebuilt file with the change, or `bun run dev` to rebuild on every save.
- The plugin's internal id is still `opencode-worktree-sidebar`, its original name. OpenCode stores pins, unread marks and settings under that id, so changing it would reset them. It also appears in the RPC routes, such as `/api/rpc/opencode-worktree-sidebar/<method>`.
- `bunfig.toml` limits installs to package versions at least a week old, for networks whose npm registry rejects very recent ones.
- The site lives in `docs/` and deploys to GitHub Pages on every push to `main` that changes it.
