# Loom for OpenCode

[![Works with OpenCode](https://opencode.ai/brand/badges/opencode-works-with-a-dark-20.svg)](https://opencode.ai)

**Every chat has a cwd.**

If one agent is on a feature branch and another is backporting the fix, OpenCode Desktop’s flat list gives both the same project letter. Loom gives each git worktree a folder with its branch, pull request and git counts. Open the folder for its sessions, or click ✱ to read its diff.

**See it live: [koskokos2.github.io/opencode-loom](https://koskokos2.github.io/opencode-loom/)**. The site has working demos of everything below and a presentation mode.

In the [content lab](https://koskokos2.github.io/opencode-loom/playground.html), pick a website chapter or slide. Each angle has five ways to tell the story: **Short version**, **Fair question**, **Under the hood**, **Field note** and **Try this**. Preview the copy with the full block, a walkthrough or a worked example. The URL keeps your choices; **Review choices → Copy brief** gives you the text. Open `docs/playground.html` to use the lab locally.

## Sidebar

The [sidebar playground](https://koskokos2.github.io/opencode-loom/sidebar-playground.html) opens with Loom’s current typography: branch names and git counts are brighter than activity times, and the Pinned heading is in sentence case. Switch either detail back to its earlier style or try six other design experiments. To use it locally, open `docs/sidebar-playground.html`.

- **See which agent needs you.** Each session shows its state. A collapsed folder shows its most urgent marker: waiting first, then running, then unread.

  | Marker | Means |
  | --- | --- |
  | Amber `!` | Waiting for a permission or an answer, from the session or one of its subagents |
  | Spinner with `1m 05s` | Running, timed through subagent handoffs and queued prompts |
  | Dot, bold title | A run finished and nobody has opened it yet, or you marked it unread |

- **Click the counts.** ↓ pulls, ↑ pushes and ✱ opens that worktree's changes. Loom runs plain `git pull` and `git push`, so your own git config applies.
- **Pin in two places.** Pin a session to the top of its folder, outside the five-row limit, or pin it globally into a Pinned section above every folder.
- **Activity at a glance.** A line under the sidebar's search shows what the pop-up's Active tab knows: sessions waiting for you, running and unread (one mark each, with the same icons as the rows), plus your folders' open PRs with their readiness dots. When it doesn't fit, running sessions fold into a count first, then unread, then PRs; waiting sessions always keep a mark each. With three or fewer sessions in a state, each mark is its own button that opens that session; with more, they join into one group, and clicking it lists just those sessions in the sidebar (click it again, or **Show all**, to go back). Turn it off with **Show activity strip** in settings.
- **Filter the list.** The funnel at the right of the sidebar's search opens a filter like the one in Git changes. **Hide idle sessions** keeps only sessions that are waiting for you, running, unread, pinned, or active more recently than **Idle after** (now, 1 or 3 days, or 1, 2 or 3 weeks), With **Idle after** set to now, the strip's session marks are hidden since the list shows the same thing; with a longer idle time they stay, to pick out the sessions that need you among the recent ones. **Hide idle folders** hides folders with no sessions, uncommitted changes, commits to push or open PR; a merged PR or commits to pull alone still count as idle, and while idle sessions are hidden, only the sessions still shown count. A dot on the funnel means a filter is on; **Reset** clears it. These choices are remembered. Clicking a strip group of four or more lists just that state until you press **Show all**.
- **See the PR at a glance.** A PR icon appears before the branch: grey for a draft, green when open, purple once merged. On an open PR, a small corner dot shows how close it is to merging: green when approved and mergeable, red for requested changes, failing checks or conflicts, amber while checks run. Hover for the full summary (review, checks, merge state) and click to open that pull request beside the session. It refreshes every 30 seconds while OpenCode is focused, and shows in the pop-up's All and New tabs too.
- **Git from the folder menu.** Right-click a folder for **Changes**, **Review PR**, **Pull**, **Push**, **Switch branch** and **Hide folder**. Close the progress window and git keeps running in the background. git never waits for a password, and each action stops after five minutes. The [folder actions demo](https://koskokos2.github.io/opencode-loom/#folder-actions) shows a guarded pull and what happens when another worktree already owns a branch.

Right-click a session for **Mark as unread**, **Rename**, **Fork**, **Changes**, **Pin**, **Pin globally** and **Archive**.

## Settings

The display options in **Settings › Loom** apply as soon as you change them. The [settings demo](https://koskokos2.github.io/opencode-loom/#settings) also lets you edit a sample Fix CI instruction and see the expanded prompt beside its attached check.

| Setting | Default | Effect |
| --- | --- | --- |
| Session list | Grouped by folder | Or **All sessions, most recent first**: one list with each session's folder name at the end of the row |
| Show branch under folders | On | The folder's current branch, under its name |
| Show git counts under folders | On | The ↓ ↑ ✱ counts next to the branch |
| Show last activity time | On | Times such as `5m` or `2h`. Running timers, waiting marks and unread dots always show |
| Folder name size | 14px | 13–18px |
| Folder order | Alphabetical | Or most recent activity first |
| Sessions per folder | 5 | 3, 5, 10 or 20 before **Show more** |

The same page also covers: showing Loom in the left sidebar, scrolling long names on hover, what happens after creating or archiving a session, model aliases, which tab the pop-up opens on, Shift+Tab, background fetch, hidden folders, and **Agent prompts**: the instructions behind Explain, Draft, Ask, Fix, Fix CI and Fix conflicts, each editable with **Reset to default**. Prompts you haven't edited pick up improved defaults when Loom updates; an edited one shows **Default updated** when its built-in version has changed since, and **Reset** puts it back. Placeholders such as `{{branch}}` are filled in when sent, and the code, threads or checks an action is about are always attached.

## Git changes

Review what the agent changed, file by file. The **Git changes** panel opens beside the conversation and is laid out like Cursor's Changes view. Open it with **Changes** or ✱. The [diff tools demo](https://koskokos2.github.io/opencode-loom/#diff-tools) lets you follow a moved block, stage one hunk, and compare asking privately with commenting on a PR.

- **Four views.** **Unstaged**, **Staged**, **Uncommitted**, or **Commits**. Commits shows every commit since the branch left its base, or one commit at a time with short SHAs and how long ago each was made (`5m`, `3h`, `2d`), read-only. The base is the branch's PR target when it has one (such as `release/2.4`), else the repo's default branch, and the Commits menu names it. Each session remembers its view across reloads.
- **Readable diffs by default.** Clean bars-only gutter indicators sized to each file's line numbers, intra-line word diff highlights that merge across single-character gaps (with whitespace dots on whitespace-only edits), subtle vertical indent guides, blended single-line edits in unified view (hover a row to clear the strike-through on removed text), violet moved-code detection with jump pills (`↗ Moved to L…`), enclosing function scopes inside collapsed gap bars, and a clickable change overview minimap rail along the right edge.
- **Keep your place.** When a function's signature scrolls out of view, it stays pinned under the file header along with its enclosing class (for example `RefundLedger › settle(entry)`); click it to jump back to the declaration, even when it's inside collapsed lines. Hover any identifier to highlight every use of it in that file. Deleted files and lockfiles start as a one-line summary with **Show diff**.
- **Accessible.** Screen readers announce added, removed, modified, and moved lines, and jumps respect your system's reduced-motion setting.
- **Unified or split diffs.** Toggle side-by-side split view from the toolbar, adjust context lines (`−` / `+` saved across sessions, plus a reversible **Show all unmodified lines** toggle), and toggle **Word wrap** or **Ignore whitespace** in the `…` menu.
- **Ask the agent, Explain & line actions.** Click or drag line numbers in the gutter to highlight a range and open an inline bar right below it: **Ask agent** to send a question or instruction about those lines to this session's agent (nothing is posted to GitHub), **Explain** for a brief summary in chat, **Attach** to quote them in the composer, **Copy** (or <kbd>⌘C</kbd>), or stage/unstage/discard just the selected lines.
- **Comment on the PR from Changes.** In **Commits › All commits** on a branch with an open PR, the line-selection bar adds **Comment on PR #N**. It posts a single review comment to GitHub (visible to everyone, unlike **Ask agent**) once your local branch is exactly the PR's latest commit and **Ignore whitespace** is off; until then, and for lines GitHub won't take (more than 3 unchanged lines from a change), the button stays disabled with the reason in its tooltip. Posted comments show up in the PR panel's threads. PRs from forks aren't supported yet.
- **Mark files as viewed.** In the same view, each file header and file-list row gets a **Viewed** checkbox that marks the file viewed on the PR, as on GitHub. Viewed files collapse and dim (and start collapsed), the toolbar shows "x / y viewed", and a file a later push changed shows **Changed since viewed** until you mark it again. States load in one request when the view opens and refresh after new commits or Refresh, with no polling.
- **Per-hunk stage & discard.** Hover any hunk to stage or unstage just that hunk (with a one-click **Undo** toast) or discard it cleanly without touching the rest of the file.
- **Stage, filter & commit from the file tree.** Check a file or a folder to stage it (a dash means it's partly staged), search by path, or filter out deleted files, test files, and lock & generated files. A collapsible commit box at the bottom of the file list (saved across sessions) includes a quick **Stage all** link when nothing is staged, **Draft** to generate a commit message matching the repo's recent style, and separate **Commit** and **Commit & Push** buttons.
- **Discard only what's unstaged.** Discard asks first (per file, per folder, or via **Discard all changes** in `…`) and uses `git restore --worktree` or `git clean -f` on the listed paths only. Staged work and ignored files are never touched.
- **Room to read.** Collapse or expand all files from the toolbar, expand the panel to full width, drag to resize the file list, or copy the file list and open the folder in your editor from `…`. The panel refreshes every five seconds while it's on screen.
- **Works in a narrow panel.** When the toolbar runs out of room, the context-line buttons and then Split, Collapse all and Expand move into `…`, the change-view picker shrinks to its counts, and long branch names keep their ending. Below 640px the file list gives way to a files menu (search, jump, stage) and the commit box docks under the diffs; below 560px split view shows as unified until the panel widens.

## Pull requests

Open a pull request from the pop-up’s **PRs** tab or a worktree’s PR icon to read threads, checks and conversation beside the session. The [review flow](https://koskokos2.github.io/opencode-loom/#review-flow) walks from a PR link in chat to approval without opening GitHub, the [author flow](https://koskokos2.github.io/opencode-loom/#author-flow) from review comments on your own PR to merging it, and the [ticket flow](https://koskokos2.github.io/opencode-loom/#ticket-flow) from a tracker ticket through the agent's work and your review to a PR; the only setup is `gh auth login` once. The [PR highlights](https://koskokos2.github.io/opencode-loom/#pr-highlights) show a dirty checkout refusing a review, an incoming comment arriving without losing your draft, and a failing assertion handed to Fix CI.

In the [live review demo](https://koskokos2.github.io/opencode-loom/#review-demos), click the green/red line counts beside the branch to open **Git changes → All commits** in the same session window. Pick a commit, or select a line in All commits to add a sample review comment. Switch back to the PR tab to reply, resolve it or ask the agent. The review, checkout and CI demos each have **Replay** and their own presentation slide. All comments, approvals and git operations in these demos are local simulations.

- **Review someone's PR.** Got a link in chat? Run **Review pull request** from the command palette: it opens the pop-up's **PRs** tab with a copied PR link filled in (or paste one into that search), finds the folder whose `origin` is that repo, and offers **Review #N**. You can also right-click a folder and pick **Review PR** to search the repo's open pull requests or type a number. Loom checks the PR out with `gh pr checkout` (forks included), then opens a new session with the PR panel and **Changes** showing all the PR's commits, compared with the PR's base branch. If the folder has uncommitted changes, **Review in a new worktree** checks the PR out beside your work instead; a branch that's already checked out in another worktree is refused rather than moved.
- **Read the description, see new pushes.** The PR's description has its own **Description** tab next to Threads, Checks and Conversation. When the author pushes commits you haven't pulled, a row says so with **Pull**, and **Comment on PR** in Changes explains why it's disabled until you do.

- **Calm header & unified blockers.** A borderless eyebrow bar (`[…] [View Changes] [Refresh] [Expand]`) flows directly into the PR icon, title, and two structured metadata rows (`branch → base` + diff stats, which open the PR's commits in Changes; `@author · age · status` + quiet `✓`/`×` reviewers). Active blockers (wrong branch with **Checkout**, merge conflicts with **Fix conflicts**, failing CI with **Fix CI**, or draft status with **Mark ready**) appear in one compact strip—collapsed to a single summary bar whenever 2+ blockers are active.
- **Approve or request changes from the panel.** On someone else's open pull request, **Approve** next to the review status submits an approving review after you confirm (no comment), and **Request changes** asks what needs to change, then submits a blocking review. Once you've approved, Approve gives way to your ✓ in the reviewer list. Both are hidden on your own PRs, drafts, and closed or merged PRs.
- **Merge from the panel.** When you can merge in that repo, **Merge** sits on the author line. It's disabled with the reason while there are conflicts, required reviews or checks, an out-of-date branch, or a merge queue. Merging asks first: pick the method the repo allows (your last choice per repo is remembered), edit the commit title and message, and optionally delete the branch on GitHub. GitHub refuses the merge if anyone pushed since the panel last refreshed. Your local folder stays on its branch.
- **Focused tabs (`Threads` | `Checks` | `Conversation` | `Description`).** Switch cleanly between review threads, CI checks (silent when passing, dot only on failures/pending, passing jobs folded behind a toggle, with log links and **Fix CI**), general PR conversation (with direct **Comment**, **Ask**, and **Fix**), and the PR's description (shown when it has one).
- **Full-bleed review threads grouped by file.** Threads, CI checks, and conversation span edge-to-edge with clean hairline separators—matching the Changes diff list with zero nested box borders. Multiple threads on the same file group under one file header with single-line left-truncating paths (`…/dir/file.ts`), Seti badges, clickable filenames (jump straight to that file in Changes), quiet 3-line diff hunks, author/bot tags (verbose bot comments clamped behind **Show more**), GitHub comment links, and hover-softened **Reply**, **Reply & resolve**, **Resolve**, **Fix**, **Ask**, and **Attach** controls (with `⌘↵` keyboard hints). **Attach** quotes the thread or comment into the message box without sending, so you can ask your own question. When expanded wide (`≥ 720px`), a right-side file index lets you jump between commented files.
- **Live, flicker-free updates.** While an open PR is on screen, Loom polls GitHub every 30 seconds in place (preserving draft replies and scroll), ticks relative ages every minute, marks newly arrived thread and conversation comments with a **New** dot/badge (**Mark seen** clears them), and keeps the loaded PR visible with a **Retry** row if a refresh fails.

## Keyboard

<kbd>⌘⇧E</kbd> opens the Sessions pop-up from anywhere, and <kbd>⇧⇥</kbd> opens it from the message box. On Windows and Linux, use Ctrl in place of ⌘.

| Tab | Shows |
| --- | --- |
| All | The same list as the sidebar |
| Active | Only sessions that are waiting for you, running or unread, with a count on the tab |
| New | Every folder, most recently active first, with its session count and last activity. Pick one to start a session there, reusing an empty session if the folder has one |
| PRs | **Mine** lists your open and draft pull requests across the GitHub repos behind your folders; **Review requested** lists others' PRs waiting on your review. Rows show review state, unresolved threads, checks and the folder that has the PR's branch checked out (or "not checked out"). Opening a review-requested PR that isn't checked out runs **Review PR** in the repo's folder. A red count on the tab means your PRs have failing checks or requested changes; it refreshes in the background when you open the pop-up. If a refresh fails, the last list stays with a **Retry** banner |

Each tab keeps its own search, and the pop-up opens with every search cleared. Search matches session titles, folder names and branches, and `#123` finds the folder whose branch has that pull request.

In the pop-up: <kbd>⇥</kbd> or <kbd>←</kbd> <kbd>→</kbd> switch tab, <kbd>⌘1</kbd>–<kbd>⌘4</kbd> jump to one, <kbd>↑</kbd> <kbd>↓</kbd> move (the pointer moves the same highlight), <kbd>Home</kbd> <kbd>End</kbd> <kbd>PgUp</kbd> <kbd>PgDn</kbd> jump, <kbd>↵</kbd> opens, <kbd>⌘.</kbd> or <kbd>⇧F10</kbd> opens the highlighted row's menu, <kbd>⌘F</kbd> searches and <kbd>esc</kbd> clears the search, then goes back or closes. Typing a search highlights the first match, so <kbd>↵</kbd> opens it; <kbd>Space</kbd> opens the highlighted row only while the search is empty. A one-line footer shows the main shortcuts until you've used the keyboard in the pop-up a few times; the keyboard button's tooltip lists them all.

**Model aliases** name the setups you use, such as _Review_ or _Coding_, each with a model and a reasoning level. With **After creating a session** set to **Pick a model alias**, a new session starts by asking which one to use.

## Details

The [session history demo](https://koskokos2.github.io/opencode-loom/#details) lets you fork at an earlier prompt, reuse an empty session, and see which worktrees still get git checks after you hide a folder. The same three examples appear in presentation mode.

- **No pile of empty drafts.** The **+** on a folder reopens an unused session there instead of creating another.
- **Fork from any prompt.** The new session keeps the history before that prompt and puts its text back in the message box.
- **Archive with Undo.** Archiving the open session takes you back to the one you had open before, even when you archive with OpenCode's own shortcut.
- **Hide folders you don't use.** A hidden folder leaves the tree and the git checks. Bring it back from **Settings › Loom**.
- **Open in your editor.** Pick an app under **Settings › Loom › Open folder in** (such as Cursor, VS Code, Zed, a terminal or Finder) to add **Open in `<App>`** to each folder's right-click menu and the Git changes `…` menu.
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
