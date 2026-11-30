# opencode-loom

An OpenCode Desktop plugin for working across several folders at once: sessions grouped by the folder they run in, so each git worktree gets its own group with its branch and git status, plus a Cursor-style view for reviewing and staging changes.

The tree appears in two places:

- **Left sidebar**, replacing the built-in session list. OpenCode has no supported way for plugins to add to the left sidebar, so this attaches to the app's internal markup. The built-in list is hidden only while the tree beside it has rendered: if the tree fails or an OpenCode update changes that markup, the built-in sidebar comes back and a notice says so once.
- **Pop-up**, opened with ⌘⇧E anywhere, or Shift+Tab when you're not in a text field, dialog or menu (it works in the message box; can be turned off in Settings), or the **Sessions** button in the title bar on drafts and the Home screen.

## Setup

Clone the repo and install dependencies:

```sh
git clone https://github.com/koskokos2/opencode-loom.git
cd opencode-loom
bun install
```

The built desktop part, `dist/gui-experimental.cjs`, is committed. Run `bun run build` after changing the plugin, and commit the rebuilt file with the change.

Then add the plugin folder to your global OpenCode config, `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-loom"],
}
```

OpenCode loads it without a restart. The plugin's internal id is still `opencode-worktree-sidebar`, its original name: OpenCode stores pins, unread marks and other settings under the id, so changing it would reset them. The id also appears in its RPC routes, such as `/api/rpc/opencode-worktree-sidebar/<method>`. Run `bun run dev` while changing the plugin to rebuild on every save.

If your network's npm registry rejects very recent package versions, `bunfig.toml` already limits installs to versions at least a week old.

## Requirements and limits

- **OpenCode Desktop**, working with its built-in local server. Sessions on other servers you've added to the app aren't listed.
- **git** on the PATH, for branches, git counts, the Git changes panel and background fetch.
- **GitHub CLI (`gh`)**, signed in, for the **PRs** tab and the pull request panel only; everything else works without it. Only repos whose `origin` remote is on github.com are covered, so GitHub Enterprise hosts aren't supported yet.
- Shortcuts are written with macOS keys (⌘); on Windows and Linux they're Ctrl. The plugin has been used on macOS only.

## Behavior

### Layout

- **Left sidebar** lists one row per folder (worktree), sorted alphabetically (or by most recent activity, under **Settings › Loom › Folder order**), with the folder name, its branch, and a git line: commits to pull (↓), commits to push (↑) and changed files (✱). Parts that are zero are left out. Each count is also a button, outlined and tinted on hover: ↓ runs **Pull…**, ↑ runs **Push…** and ✱ opens **Changes…**, the same as the folder menu. When `gh` is signed in and the folder's branch has a GitHub pull request (not on the default branch, ignoring closed PRs), a PR icon appears before the branch name: grey for draft, green for open, purple for merged. Clicking it opens the **#number** pull request side panel on the current session when that session belongs to the folder, or in a new (or unused) session in that folder otherwise.
- **Pop-up** has four tabs in place of a title. **All** shows the same folder list as the left sidebar, git counts included. **New** lists every folder (hidden ones excluded) with its branch and no sessions, the folder with the most recent session activity first and folders without sessions last; clicking one, or Enter on a highlighted one, closes the pop-up, starts a session there the same as its **+** in the sidebar (reusing an empty session if the folder has one), and then does what **After creating a session** in Settings says: nothing, OpenCode's model picker, or a choice of model aliases first. The picker is the app's own, opened through an internal command; if an update renames that command, the session still opens, just without the picker. **Active** lists only sessions that are waiting for you, running or unread, in that order and newest first within each, each with its folder name, as in the Pinned section (hover it for the branch); the tab shows how many there are. **PRs** lists your open and draft pull requests in the GitHub repos behind your folders (their `origin` remotes), newest activity first: the title, the repo and number with a **Draft** badge and the review state (approved, changes requested, review required), then the total number of conversation and review comments, the number of unresolved review threads, and a dot for the latest checks (green passed, red failed, amber running). It uses the GitHub CLI's login: without `gh`, or with `gh` signed out, the tab says so. It loads when you open the tab, at most once a minute, then every 3 minutes while the window is focused, and the refresh button reloads it. Clicking a row, or Enter on a highlighted one, closes the pop-up and opens the pull request in a **#number** side-panel tab (see below). The search box filters all four; it is separate from the left sidebar's search, so each keeps its own text. While the pop-up is open, Tab and Shift+Tab cycle through the tabs instead of moving focus. Up and Down highlight rows in turn, wrapping at the ends; Enter, or Space once a row is highlighted, opens a session, collapses or expands a folder, or presses **Show more**/**Show less**, as a click does. Typing in the search box drops the highlight. ⌘F puts the cursor in the search box and selects its text. Hovering the keyboard button at the end of the tab row lists these keys (⇥ switch tab, ↑↓ move, ↵ open, ⌘F search, esc close; in the alias step ↑↓ move, ↵ create, esc back).
- **Folders** include every project and worktree OpenCode knows about, even without sessions. Folders without sessions are dimmed.
- **Sessions** come from the 400 most recent top-level sessions. Subagent and archived sessions aren't listed.
- **Search** filters by what's shown — session title, folder name, and (when shown) branch name — and shows every match.

### Sessions

- Each folder shows its **5 most recent** sessions (3, 10 or 20 under **Settings › Loom › Sessions per folder**). **Show more** adds that many again and **Show less** goes back. The current session always stays visible. "Recent" and the time on each row (`5m`, `2h`, `3d`) count from the session's last activity, meaning when its latest run started or ended; renaming, reading or moving a session doesn't change it. Hovering a session shows an archive button just before the time, which does the same as **Archive** in its menu.
- An **amber exclamation mark** marks a session waiting for you: a permission request or a question from it or one of its subagents. It takes priority over the other markers.
- A **spinner** marks a running session, with how long it has been running, such as `1m 05s`. A session counts as running while any of its subagents runs or it has queued prompts, and the timer runs from the start of the whole run, through handoffs to and from subagents. An **unread** session has a bold title and a dot. A session is unread when a run finished and nobody viewed it yet, or when you marked it unread here. Opening it clears the mark.
- A **collapsed folder** holding the open session is highlighted like the open session row would be. A collapsed folder also shows the amber exclamation mark when any session inside waits for you, otherwise a spinner when any is running, otherwise a dot when any is unread. Expanded folders don't, since their sessions show it.
- **Long titles** scroll on hover after 0.4 seconds. With **Scroll long names on hover** off in Settings, or macOS Reduce motion on, they stay still and show the full name as a tooltip.
- **Clicking a session** opens it. **+** on a folder starts a new session in that folder, or reopens an unused one already there (no title and never run), so repeated clicks don't pile up empty sessions.

### Session menu (right-click)

- **Mark as unread / Mark as read.** Marking read also tells OpenCode the session was viewed. Marking unread only affects this plugin; OpenCode keeps its own unread marks inside the app, where plugins can't reach them.
- **Rename…** changes the title in OpenCode, so it shows everywhere.
- **Fork…** works like OpenCode's **Fork from message**: pick a prompt, and the new session keeps the history before it, with that prompt's text back in the message box. **Whole conversation** copies everything. Attached files and line comments from the prompt aren't restored.
- **Changes…** opens the session with the **Git changes** panel for its folder.
- **Pin** keeps the session at the top of its folder, outside the 5-session limit.
- **Pin globally** moves the session to a **Pinned** section above all folders. A session has one pin at most.
- **Archive** archives the session in OpenCode, which removes it from the tree. The notice that follows has **Undo**. If it was the open session, the session you had open before it comes back; without one, the session below it in the same folder opens (the one above when it was last), and if the folder has no other sessions, a new one opens there. **Settings › Loom › After archiving the open session** can switch this to always the session below, or to staying put. The same applies when the open session is archived elsewhere, such as with OpenCode's own ⌘⇧S, though without the **Undo** notice.

### Folder menu (right-click)

- **Changes…** opens the **Git changes** panel for the folder on the current session when that session belongs to the folder, or in an unused (empty) or new session there otherwise.
- **Pull…** and **Push…** run plain `git pull` and `git push`, so your git config applies (merge or rebase, setting up the upstream branch).
- **Switch branch…** lists local branches, newest first, then up to 2,000 remote branches. Picking `origin/foo` switches to local `foo`, creating it to track `origin/foo` if needed. A branch checked out in another worktree can't be picked.
- These three open a progress pop-up with the folder and branch, a status line, and git's latest progress line; **Show output** reveals the full log. Closing it while git runs (✕, Escape or clicking outside) leaves git running in the background.
- On success the pop-up closes and a notice shows a one-line summary, such as "Already up to date" or "Pushed to feature". On failure it stays open with git's error and the full output. If it was sent to the background, an error notice offers **Show details**.
- git never waits for a password, an action stops after 5 minutes, and a folder runs one action at a time.
- **Pull…** and **Switch branch…** ask first when a session in that folder is running.
- **Hide folder** removes the folder from the tree and from git checks. To bring it back, press **Show** next to it under **Settings › Loom › Hidden folders**.

### Git changes panel

A side-panel tab for reviewing and staging a folder's uncommitted changes, laid out like Cursor's Changes view. Open it with **Changes…** from a folder or session menu, or from the side panel's **+** menu (**Git changes**).

- **Header:** pick **Unstaged** (working copy against the index), **Staged** (index against the last commit) or **Uncommitted** (both), each with its +/− totals, muted until you hover them. **Commits ›** lists the branch's own commits (those its base branch, usually `origin/master` or `origin/main`, doesn't have; merge commits left out) with their +/− counts: pick **All commits** for everything since the branch left its base, or a single commit. Commit views are read-only: no checkboxes or discard buttons. The branch button opens **Switch branch…**. The file-tree button at the far right hides or shows the file list. Drag the list's left edge to resize it, double-click the edge to reset; both are remembered. **Expand** (←|→) hides the conversation so the panel takes the full width; press it again to bring the conversation back.
- **File list:** search, a checkbox that stages or unstages everything listed, and a tree with single-child folders merged into one row. Each file shows its line counts and change type; hovering or selecting the file swaps them for a **Discard changes** button when the file has unstaged changes. A checkbox is checked when the file is fully staged and shows a dash when only part of it is. Checking a folder stages everything under it.
- **Diffs:** every file in the chosen view, one after another in file-list order, with line numbers, added and removed lines, and syntax highlighting in the theme's colors. Clicking a file's header collapses it to just the header, and clicking again expands it. The header button left of **Expand** collapses every file, or expands them all once all are collapsed. Headers stay at the top while their file scrolls past. Picking a file in the list scrolls to its diff. Diffs load as they come into view. Unchanged stretches collapse into "N unmodified lines" bars: the arrows show 20 more lines, the label shows all of them. **Discard changes** (the undo arrow) asks first, then puts the file back to its staged or committed version; a new file is deleted. The same arrow appears when hovering a folder in the file list, for everything under it, and as **Discard all changes** in the header and when hovering the "N files changed" row, for every file listed (search narrows it). All three keep staged changes and only discard what's unstaged, using `git restore --worktree` for changed files and `git clean -f` for new ones, limited to the listed paths; ignored files are never touched. They're hidden in the **Staged** and commit views.
- The panel refreshes every 5 seconds while visible and right after each change. Panels narrower than 640px hide the file list and disable its button; widen the panel or use **Expand** to get it back.

Expand hides the conversation through the app's internal markup. If an OpenCode update changes it, Expand widens the panel as far as the app allows instead.

### Pull request panel

A side-panel tab for one pull request, opened from the pop-up's **PRs** tab. Like **Changes…**, it opens in a new session (or an unused empty one) in the PR's folder: the one checked out on the PR's branch, else the repo's root folder (as OpenCode records it). Only when no folder belongs to the repo does it go on the open session. It shows:

- **Header:** repo and number, title (a link that opens the PR on GitHub in your default browser), badges for open or draft, review state, checks and merge conflicts, then author, branch → base, files changed with +/− lines, and when it was last updated.
- **Branch check:** when the session's folder isn't on the PR's branch (for example the root folder on `master`), an amber note says so, with a **Switch branch…** button.
- **Unresolved comments:** every unresolved review thread with its file and line (marked **Outdated** when the code has moved on) and each comment's author, age and body as Markdown. Resolved threads and diffs aren't shown.
- **Ask agent:** each thread has an **Ask agent** button, and the heading has **Ask agent about all** when there's more than one. They send the thread(s) to the session's agent right away, as a quote with the PR, file, line and every comment, asking it to explain each comment, judge whether it's valid and suggest options with trade-offs, without changing code yet. With the agent already working, the message is steered or queued per your follow-up setting, as pressing Enter would. The buttons are disabled while nothing can be sent.
- **Fix:** each thread also has **Fix**, and the heading **Fix all**. They send the thread(s) with the `gh` commands to reply to and resolve each one, and ask the agent to check it's on the PR's branch, make the smallest fix, run the relevant checks, commit with a one-line message and push, then reply on the thread as the PR author and resolve it. A thread the agent thinks shouldn't lead to a code change is left untouched and explained instead.

While the panel is on screen and the window focused, it checks GitHub every 30 seconds; it stops when another tab is in front, the window is in the background, or the panel is closed. Replies and threads that arrive after the PR was opened are marked **New** (a new thread gets a **New thread** badge and a blue outline, a new reply a blue edge), with a count by the heading and **Mark as seen** to clear them. The refresh button checks at once. Like the PRs tab, it uses the GitHub CLI's login. Each session remembers its own PR across reloads and restarts (the 50 most recent sessions are kept), so a session's PR tab keeps showing that PR.

### Commands

| Command | Does |
|---|---|
| Show sessions (⌘⇧E) | Opens or closes the sessions pop-up |
| Show/Hide Loom in left sidebar | Turns Loom's list in the left sidebar on or off, like the setting |
| Show/Hide Home, Search and New session in left sidebar | Toggles the built-in buttons above the tree (hidden by default) |
| Manage hidden folders… | Opens **Settings › Loom**, which lists hidden folders |
| Refresh sessions sidebar | Reloads the session list |

### What's saved

Pins, unread marks, hidden folders, collapsed folders and the left sidebar settings survive restarts. They exist only in this plugin; the built-in session list doesn't know about them. **Show more** expansion resets on restart.

## Settings

**Settings › Loom** holds the plugin's options; they survive restarts.

| Setting | Default | Effect |
| --- | --- | --- |
| Show in left sidebar | On | Loom's list replaces the app's session list in the left sidebar. Off brings the app's list back; the ⌘⇧E pop-up still works. The **Show/Hide Loom in left sidebar** command flips the same setting. |
| Opens on | The last tab used | Which tab the Sessions pop-up opens on: the last one used (reset to **All** when the window reloads), always **All**, or **Active** whenever a session is running, waiting for you or unread, else **All**. |
| Shift+Tab opens the pop-up | On | Shift+Tab opens the Sessions pop-up from the message box or the page; off gives Shift+Tab back to normal focus movement. The same section shows the pop-up's main shortcut (⌘⇧E unless changed in **Settings › Shortcuts**). |
| Fetch in the background | Every 3 minutes | How often each repo is fetched in the background: off, every minute, every 3 minutes or every 10 minutes. See [Git status refresh](#git-status-refresh). |
| After archiving the open session | Open the previous session | Where to go when you archive the session you're in: the session you had open before it (in any folder), the one below it in its folder, or stay. Without a previous session, or with no session below, a neighbour in the folder opens; with none left in the folder, a new session opens. The previous-session history is kept per window and starts empty after a reload. |
| Scroll long names on hover | On | Cut-off names scroll on hover. Off keeps them still and shows the full name as a tooltip instead. |
| Session list | Grouped by folder | **All sessions, most recent first** replaces the folder tree in the left sidebar and the pop-up's **All** tab with one list of every session, newest activity first, each with its folder name at the end of the row (like the Pinned section) and its time or status. Globally pinned sessions stay in the Pinned section above; hidden folders stay hidden. Folder rows, with their **+** and git counts, aren't shown in this layout, so start sessions from the pop-up's **New** tab. |
| Show branch under folders | On | Shows each folder's current branch under its name, in the left sidebar and the pop-up (including **New**). Off hides it; the git counts have their own switch. |
| Show git counts under folders | On | Shows the ↓ ↑ ✱ counts next to each folder's branch, in the left sidebar and the pop-up. Off hides them; the branch name, background fetch and the Git changes panel are unaffected. |
| Show last activity time | On | Shows how long ago each session last ran (`5m`, `2h`, `3d`) in the left sidebar. Off hides it in the left sidebar only; the pop-up still shows it, and running timers, waiting marks and unread dots stay visible. |
| Folder name size | 14px | Text size for folder names (`13px`–`18px` in `0.5px` steps) in the left sidebar and the pop-up's **All** tab. |
| Folder order | Alphabetical | Sorts folders in the left sidebar and the pop-up's **All** tab alphabetically, or by most recent session activity, newest first; folders without sessions go last. |
| Sessions per folder | 5 | How many sessions each folder lists before **Show more** (3, 5, 10 or 20), in the left sidebar and the pop-up's **All** tab. Changing it collapses any folders you expanded with **Show more**. |
| After creating a session | Nothing | What follows **+** on a folder in the sidebar, or picking a folder in the pop-up's **New** tab: nothing, OpenCode's model picker on the new session, or a choice of model aliases (see below). |

### Model aliases

**Model aliases** are named models, such as *Review* or *Coding*, each with a model and a reasoning level. **Add alias…** opens a form with a name and a searchable list of every model from your connected providers, grouped by provider with collapsible groups. A **Recent** group at the top lists the models of your five most recently active sessions, with their provider. The picked model shows a reasoning-level dropdown beside its name, starting at Medium when the model offers it, else at its first level. Models you hid in OpenCode's own picker still appear, because plugins can't read that choice. Each alias row has move up/down, edit and delete buttons; the order is the order offered when creating a session. An alias whose model or reasoning level is no longer available is greyed out, here and when creating a session.

With **After creating a session** set to **Pick a model alias**, picking a folder shows a second step in the pop-up instead of creating the session at once: the aliases, then **Default model** and **Other model…** (OpenCode's picker). Arrows, Enter, search and Escape (back to the folders) work there too. **+** in the sidebar opens the pop-up straight at this step. Picking an alias creates the session and selects its model and reasoning, the way the model picker would; if that fails, the session keeps its default model and a notice says so. With no aliases yet, OpenCode's picker opens instead.

### Hidden folders

At the bottom of the page, **Hidden folders** lists every folder hidden with **Hide folder**, by name with its full path, and a **Show** button that brings it back.

## Git status refresh

The plugin's server part runs `git status` for each folder. Folders refresh:

- right after OpenCode activity (an agent step, a session going idle, a shell command, a branch change), after a pull, push or switch from the menu, and when the folder list changes
- every **10 seconds** for repos with git's file watcher turned on
- every **60 seconds** for all other repos

Refreshes pause while the OpenCode window is hidden. The ↓ count compares against the last fetch, so the plugin also fetches in the background, the way VS Code's `git.autofetch` does:

- Each repository is fetched at most once per period, every 3 minutes unless changed under **Settings › Loom › Fetch in the background** (which can also turn it off), and only while an OpenCode window is focused. Worktrees of one repo share a single fetch.
- It runs a plain `git fetch` from the default remote. It never pulls, pushes or prunes.
- Hidden folders, and folders with a pull, push or branch switch running, are skipped.
- Failures are ignored. If a fetch fails because of credentials (for example a declined SSH key approval), that repo isn't fetched again until a manual **Pull…** or **Push…** there succeeds.

### Turn on git's file watcher for faster refreshes

On a large repo, `git status` has to check every file, which takes about 0.3 seconds per worktree for a repo with 20,000 files. git's built-in file watcher (`core.fsmonitor`) and untracked-file cache bring that down to about 70 ms.

Run this once in each repo's main checkout:

```sh
git config core.fsmonitor true
git config core.untrackedCache true
```

Worktrees share the main checkout's config, so this also covers every worktree of that repo. git starts a small background process per repo to watch for changes.

The plugin checks each repo's setting when it loads and again every 5 minutes, so a repo moves to the 10-second refresh shortly after you turn the watcher on, without a restart.

The plugin reads status without taking git's lock, so its frequent checks never block your own git commands. Because of that, it never saves the watcher's snapshot itself; your own git commands keep the snapshot current. After turning the watcher on, run `git status` once in each worktree so the first snapshot gets saved.
