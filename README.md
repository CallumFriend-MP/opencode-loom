# opencode-loom

An OpenCode Desktop plugin for working across several folders at once: sessions grouped by the folder they run in, so each git worktree gets its own group with its branch and git status, plus a Cursor-style view for reviewing and staging changes.

The tree appears in two places:

- **Left sidebar**, replacing the built-in session list. OpenCode has no supported way for plugins to add to the left sidebar, so this attaches to the app's internal markup. The built-in list is hidden only while the tree beside it has rendered: if the tree fails or an OpenCode update changes that markup, the built-in sidebar comes back and a notice says so once.
- **Pop-up**, opened with ⌘⇧E anywhere, or the **Sessions** button in the title bar on drafts and the Home screen.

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

## Behavior

### Layout

- **Left sidebar** lists one row per folder (worktree), sorted alphabetically, with the folder name, its branch, and a git line: commits to pull (↓), commits to push (↑) and changed files (✱). Parts that are zero are left out.
- **Pop-up** shows the same folder list as the left sidebar, git counts included.
- **Folders** include every project and worktree OpenCode knows about, even without sessions. Folders without sessions are dimmed.
- **Sessions** come from the 400 most recent top-level sessions. Subagent and archived sessions aren't listed.
- **Search** filters sessions by title or folder path and shows every match.

### Sessions

- Each folder shows its **5 most recent** sessions. **Show more** adds 5 at a time and **Show less** goes back to 5. The current session always stays visible.
- An **amber exclamation mark** marks a session waiting for you: a permission request or a question from it or one of its subagents. It takes priority over the other markers.
- A **spinner** marks a running session, with how long it has been running, such as `1m 05s`. An **unread** session has a bold title and a dot. A session is unread when a run finished and nobody viewed it yet, or when you marked it unread here. Opening it clears the mark.
- A **collapsed folder** shows the amber exclamation mark when any session inside waits for you, otherwise a spinner when any is running, otherwise a dot when any is unread. Expanded folders don't, since their sessions show it.
- **Long titles** scroll on hover after 0.4 seconds, unless macOS Reduce motion is on.
- **Clicking a session** opens it. **+** on a folder starts a new session in that folder, or reopens an unused one already there (no title and never run), so repeated clicks don't pile up empty sessions.

### Session menu (right-click)

- **Mark as unread / Mark as read.** Marking read also tells OpenCode the session was viewed. Marking unread only affects this plugin; OpenCode keeps its own unread marks inside the app, where plugins can't reach them.
- **Rename…** changes the title in OpenCode, so it shows everywhere.
- **Fork…** works like OpenCode's **Fork from message**: pick a prompt, and the new session keeps the history before it, with that prompt's text back in the message box. **Whole conversation** copies everything. Attached files and line comments from the prompt aren't restored.
- **Changes…** opens the session with the **Git changes** panel for its folder.
- **Pin** keeps the session at the top of its folder, outside the 5-session limit.
- **Pin globally** moves the session to a **Pinned** section above all folders. A session has one pin at most.
- **Archive** archives the session in OpenCode, which removes it from the tree. The notice that follows has **Undo**. If it was the open session, the next session in the same folder opens (the one above it when it was last); if the folder has no other sessions, a new one opens there.

### Folder menu (right-click)

- **Changes…** opens the **Git changes** panel for the folder in a new session there, or in an unused (empty) session already in that folder.
- **Pull…** and **Push…** run plain `git pull` and `git push`, so your git config applies (merge or rebase, setting up the upstream branch).
- **Switch branch…** lists local branches, newest first, then up to 2,000 remote branches. Picking `origin/foo` switches to local `foo`, creating it to track `origin/foo` if needed. A branch checked out in another worktree can't be picked.
- These three open a progress pop-up with the folder and branch, a status line, and git's latest progress line; **Show output** reveals the full log. Closing it while git runs (✕, Escape or clicking outside) leaves git running in the background.
- On success the pop-up closes and a notice shows a one-line summary, such as "Already up to date" or "Pushed to feature". On failure it stays open with git's error and the full output. If it was sent to the background, an error notice offers **Show details**.
- git never waits for a password, an action stops after 5 minutes, and a folder runs one action at a time.
- **Pull…** and **Switch branch…** ask first when a session in that folder is running.
- **Hide folder** removes the folder from the tree and from git checks. **Manage hidden folders…** brings it back.

### Git changes panel

A side-panel tab for reviewing and staging a folder's uncommitted changes, laid out like Cursor's Changes view. Open it with **Changes…** from a folder or session menu, or from the side panel's **+** menu (**Git changes**).

- **Header:** pick **Unstaged** (working copy against the index), **Staged** (index against the last commit) or **Uncommitted** (both), each with its +/− totals, muted until you hover them. **Commits ›** lists the branch's own commits (those its base branch, usually `origin/master` or `origin/main`, doesn't have; merge commits left out) with their +/− counts: pick **All commits** for everything since the branch left its base, or a single commit. Commit views are read-only: no checkboxes or discard buttons. The branch button opens **Switch branch…**. The file-tree button at the far right hides or shows the file list. Drag the list's left edge to resize it, double-click the edge to reset; both are remembered. **Expand** (←|→) hides the conversation so the panel takes the full width; press it again to bring the conversation back.
- **File list:** search, a checkbox that stages or unstages everything listed, and a tree with single-child folders merged into one row. Each file shows its line counts and change type; hovering or selecting the file swaps them for a **Discard changes** button when the file has unstaged changes. A checkbox is checked when the file is fully staged and shows a dash when only part of it is. Checking a folder stages everything under it.
- **Diffs:** every file in the chosen view, one after another in file-list order, with line numbers, added and removed lines, and syntax highlighting in the theme's colors. Clicking a file's header collapses it to just the header, and clicking again expands it. The header button left of **Expand** collapses every file, or expands them all once all are collapsed. Headers stay at the top while their file scrolls past. Picking a file in the list scrolls to its diff. Diffs load as they come into view. Unchanged stretches collapse into "N unmodified lines" bars: the arrows show 20 more lines, the label shows all of them. **Discard changes** (the undo arrow) asks first, then puts the file back to its staged or committed version; a new file is deleted.
- The panel refreshes every 5 seconds while visible and right after each change. Panels narrower than 640px hide the file list and disable its button; widen the panel or use **Expand** to get it back.

Expand hides the conversation through the app's internal markup. If an OpenCode update changes it, Expand widens the panel as far as the app allows instead.

### Commands

| Command | Does |
|---|---|
| Show sessions (⌘⇧E) | Opens or closes the sessions pop-up |
| Sessions in left sidebar… | Replaces the built-in list, shows the tree above it, or turns the left sidebar tree off |
| Show/Hide Home, Search and New session in left sidebar | Toggles the built-in buttons above the tree (hidden by default) |
| Manage hidden folders… | Shows a hidden folder again |
| Refresh sessions sidebar | Reloads the session list |

### What's saved

Pins, unread marks, hidden folders, collapsed folders and the left sidebar settings survive restarts. They exist only in this plugin; the built-in session list doesn't know about them. **Show more** expansion resets on restart.

## Git status refresh

The plugin's server part runs `git status` for each folder. Folders refresh:

- right after OpenCode activity (an agent step, a session going idle, a shell command, a branch change), after a pull, push or switch from the menu, and when the folder list changes
- every **10 seconds** for repos with git's file watcher turned on
- every **60 seconds** for all other repos

Refreshes pause while the OpenCode window is hidden. The ↓ count compares against the last fetch; the plugin never fetches on its own.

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
