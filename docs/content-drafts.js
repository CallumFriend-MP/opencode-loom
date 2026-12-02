const editorialTopics = {
  branches: {
    label: "Which checkout owns the chat",
    example:
      "“Partial refunds” and “Round sub-cent deltas” both have a C badge. Fair enough: both are checkout-api. Only one lives on fix/fx-rounding, though. That’s a useful detail before you ask an agent to change the refund math.",
    steps: [
      "Find “Partial refunds” in the flat list.",
      "Find it again under feat/partial-refunds in Loom.",
      "Click ✱ on that folder for the patch that goes with the chat.",
    ],
  },
  attention: {
    label: "Which agent needs a human",
    example:
      "The rounding agent has been running for twenty minutes. Webhook retries has stopped for a permission. The timer looks busier, but answering the little amber mark is the thing that gets a run moving.",
    steps: [
      "Find the amber mark on Webhook retries.",
      "Fold its worktree and look beside the folder name.",
      "Open the folder again to get back to the session asking the question.",
    ],
  },
  pins: {
    label: "Where to pin the regulars",
    example:
      "The refund spec makes sense at the top of the refunds folder. The release checklist is for whatever branch you’re shipping today. Pin the spec locally and the checklist globally; they’ll still be there after a few newer chats turn up.",
    steps: [
      "Right-click a session and choose Pin.",
      "Check the top of its folder, above the ordinary rows.",
      "Try Pin globally on a session you want handy with the folder closed.",
    ],
  },
  layout: {
    label: "Branch order or time order",
    example:
      "At review time you know the branch: feat/partial-refunds. After lunch you know you were just in that chat. Grouped folders answer the first lookup. Most recent first answers the second, with the folder name still on the row.",
    steps: [
      "Find the refund chats in the grouped list.",
      "Set Session list to All sessions, most recent first.",
      "Look at the end of a row for the worktree it came from.",
    ],
  },
  density: {
    label: "What earns a row",
    example:
      "On a laptop, a column of “2h” can cost more pixels than it’s worth. Turn off last activity time. A running agent still has its stopwatch, and the session waiting on a permission still has its mark.",
    steps: [
      "Turn off Show last activity time.",
      "Compare an idle row with one that’s still running.",
      "Lower Sessions per folder; Show more keeps the rest within reach.",
    ],
  },
  git: {
    label: "Git in this worktree",
    example:
      "main is three commits behind; fix/fx-rounding has one to push. That’s ↓3 on one folder and ↑1 on another. Click the count for the branch you mean. The chat that happens to be open doesn’t get a vote.",
    steps: [
      "Find the open chat on main.",
      "Click ↑1 beside fix/fx-rounding.",
      "Check main’s count. Those three incoming commits are still there.",
    ],
  },
  progress: {
    label: "What happens to a running pull",
    example:
      "git is still receiving objects when a different session asks a question. Close the progress window, answer the agent and let the pull finish. Closing the window was never a request to kill git.",
    steps: [
      "Click Pull ↓2 while the refunds agent is running.",
      "Continue, then close the progress window.",
      "Watch the count clear when git finishes in the background.",
    ],
  },
  diff: {
    label: "A move hiding in a deletion",
    example:
      "The refund calculation disappears at line 38. Follow the violet link to line 82: the cap, the subtraction and the return all made the trip together.",
    steps: [
      "Read the three removed lines in limits.ts.",
      "Follow Moved to L82 to the matching addition.",
      "Use Moved from L38 to jump back.",
    ],
  },
  noise: {
    label: "Leave the unrelated hunk out",
    example:
      "The cap fix and a rename share a file, but only one belongs in the commit. Stage the cap: one hunk enters the index, the other stays in the working tree.",
    steps: [
      "Stage the refund cap, leaving the rename alone.",
      "Check the index count: one of two.",
      "Use Undo to put that hunk back.",
    ],
  },
  lines: {
    label: "Give the question line numbers",
    example:
      "“Why the fallback?” could mean three different returns. Select the one with merchant.refundCap, then ask. The agent gets the file and the selected code; nobody on GitHub gets a comment while you’re figuring it out.",
    steps: [
      "Click a gutter number, or drag to include the next line.",
      "Choose Explain for a quick read, or Ask agent to phrase the question yourself.",
      "Read the answer in the session beside the diff.",
    ],
  },
  staging: {
    label: "What goes in this commit",
    example:
      "The fix and a ‘while I’m here’ rename landed in the same file. Stage the fix by hunk. In Staged you should see the behavior change; in Unstaged you can have that conversation about naming later.",
    steps: [
      "Hover a changed line to find the hunk action.",
      "Stage the hunk and look for the Undo confirmation.",
      "Use the file checkbox when the whole file belongs in the commit.",
    ],
  },
  threads: {
    label: "Talk through the nit or fix it",
    example:
      "The reviewer asks whether every merchant really gets the same refund cap. Reasonable question. Ask lets the agent check the code first. If the cap does belong in merchant settings, Fix has an actual job to do.",
    steps: [
      "Click the +/− count on #481 to open All commits.",
      "Read the return in limits.ts, then switch back to #481.",
      "Choose Ask on the cap thread. Read the answer beside it.",
    ],
  },
  checkout: {
    label: "Put a review on its own branch",
    example:
      "You’ve been asked to review #481 while your half-written fix is still in another checkout. Leave the fix there. Run Review PR from a clean folder and you get the requested branch, its commits and a fresh session to read them in.",
    steps: [
      "Right-click a clean folder and choose Review PR.",
      "Pick the PR by title, number or URL.",
      "Check its commits in Changes with the review threads alongside.",
    ],
  },
  reviewPath: {
    label: "Keep the draft through a refresh",
    example:
      "You’re halfway through answering the expiry question on cache.ts:18 when the reviewer adds a failing test. The new comment gets a badge; your unsent words are still in the box.",
    steps: [
      "Edit the unsent reply on cache.ts:18.",
      "Receive a follow-up. Check that your words survived.",
      "Mark it seen. The thread stays open.",
    ],
  },
  ci: {
    label: "Read the red job first",
    example:
      "The types check and the bundle builds. The expiry test still fails. Fix CI gives the agent the failing check to investigate on the PR’s branch.",
    steps: [
      "Find tests / flag expiry under Checks.",
      "Expand Passed checks (2) to see what succeeded.",
      "Follow Fix CI from the failed job into the session.",
    ],
  },
  requestedPR: {
    label: "Take the requested review",
    example:
      "web-app is clean and on main. Opening #1131 from Review requested checks out feat/flag-cache there, then opens a review session with the PR and Changes together.",
    steps: [
      "Read the starting branch in web-app.",
      "Open #1131 under Review requested.",
      "Check the branch in the title bar when the session opens.",
    ],
  },
  reviewCommits: {
    label: "Read the patch a commit at a time",
    example:
      "One commit adds the cache hit; the other tests a fresh entry. Both belong to #1131. Pick the test commit in Changes and the source hunk drops out of that view.",
    steps: [
      "Check out #1131.",
      "In Git changes, pick Cover a cache hit.",
      "Switch back to All commits to put the test beside the source.",
    ],
  },
  expiryFix: {
    label: "Watch the fix earn its green check",
    example:
      "The job expected false and got a cached true. The sample agent adds an expiry guard, runs the cache tests and pushes the fix. The panel goes green when the new run passes.",
    steps: [
      "Open Logs and read the two values.",
      "Run Fix CI and watch the edit to cache.ts:18.",
      "Compare the assertion with the log on the new commit.",
    ],
  },
  search: {
    label: "Find the chat by the bit you remember",
    example:
      "You remember ‘rounding.’ You don’t remember whether that was the chat title, the folder or the branch. Sessions searches all three. Type it once and press Enter on the highlighted match.",
    steps: [
      "Open Sessions.",
      "Type a piece of the title, branch or folder name.",
      "Use Enter for the first match, or the arrow keys for the next one.",
    ],
  },
  queue: {
    label: "Read the waiting ones first",
    example:
      "After a test run you come back to a spinner, an unread dot and a permission request. The spinner can cope. Active puts the permission request first, keeps the other two and leaves the idle chats out.",
    steps: [
      "Switch the Sessions pop-up to Active.",
      "Start with any row carrying the waiting mark.",
      "Use All when you need an idle session as well.",
    ],
  },
  drafts: {
    label: "Use the empty session you have",
    example: "Refund tests is open. Hit + and the highlight moves to the empty draft; the count stays at two.",
    steps: ["Open Refund tests.", "Hit + on checkout-api.", "Hit + again. Still two sessions."],
  },
  hidden: {
    label: "Keep the checkout, lose the row",
    example:
      "Hide release-2.4. Its directory stays put, but Loom now checks git in just one worktree. Show brings the second folder and its checks back.",
    steps: ["Find release-2.4 under Worktrees.", "Click Hide folder.", "Click Show to bring it back."],
  },
  fork: {
    label: "Branch the conversation at a prompt",
    example:
      "The investigation was useful; the rewrite went sideways. Fork at “Patch the handler.” Only the earlier exchange comes along, with the selected prompt ready to edit instead of already sent.",
    steps: [
      "Pick the second prompt and fork here.",
      "Read the one earlier exchange and edit the unsent draft.",
      "Go back to the source. All three original prompts are still there.",
    ],
  },
  prompt: {
    label: "Change what the agent is asked to do",
    example:
      "You want a reproduction before a patch. Rewrite the Fix CI instruction. Loom fills in the branch and attaches the failed check even if your prompt never mentions a test.",
    steps: [
      "Edit the sample Fix CI instruction.",
      "Include {{count}} or {{branch}} and read the expanded preview.",
      "Remove the placeholders. The failed check is still attached.",
    ],
  },
  setup: {
    label: "Load the local checkout",
    example:
      "The built desktop plugin is in the repo. Clone it, install its dependencies with bun and give OpenCode the absolute path to that folder. You don’t need a local build, and you can leave Desktop open.",
    steps: [
      "Clone the repo and run bun install inside it.",
      "Add that folder’s absolute path to plugins in opencode.jsonc.",
      "Open Sessions in Desktop to check it loaded.",
    ],
  },
  needs: {
    label: "Where git ends and gh starts",
    example:
      "You can group sessions and read local diffs before gh knows who you are. The sidebar gets worktree facts from git. Sign in with gh when you want the pull requests, checks and review threads from github.com.",
    steps: [
      "Use OpenCode Desktop’s built-in local server.",
      "Make sure git is on your PATH.",
      "Sign in with gh if you want the GitHub parts.",
    ],
  },
  firstRun: {
    label: "Take it for a spin on a real branch",
    example:
      "Pick the branch with the half-finished fix. You probably know the chat title and which file changed. Open the folder, find the chat and hit ✱. That’s a better smoke test than looking at somebody else’s screenshots.",
    steps: [
      "Find a checkout you already use.",
      "Open the chat you left there.",
      "Click its changed-file count and see whether it’s the patch you expected.",
    ],
  },
}

// The first angle’s short version lives on the website or slide itself.
const editorialBlocks = {
  intro: [
    {
      topic: "branches",
      question: [
        "Which checkout|did I tell it to fix?",
        "Open the folder in the sidebar. The branch is on the heading, the chats are underneath, and ✱ takes you to that checkout’s diff.",
      ],
      mechanics: [
        "Group chats|by worktree.",
        "git already distinguishes main from the checkout next door. Loom uses that same boundary for sessions in OpenCode Desktop.",
      ],
      note: [
        "Two branches.|Both called “fix tests.”",
        "Good thing the session title isn’t the only clue. Loom shows the worktree and branch, even if past you wasn’t feeling descriptive.",
      ],
      demo: [
        "Start with|the refund branch.",
        "Find “Partial refunds” in both sidebars below. In Loom you can tell where the patch lives before opening the chat.",
      ],
    },
    {
      topic: "attention",
      statement: [
        "One of these agents|is waiting on you.",
        "The rounding job is running. Webhook retries needs permission. Even with both folders closed, Loom shows you which one could use an answer.",
      ],
      question: [
        "Is it thinking,|or did it ask me something?",
        "A timer means the run is still going. An amber mark means there’s a question or a permission request. You can see either from the worktree.",
      ],
      mechanics: [
        "Waiting beats|running.",
        "A folded worktree shows its most urgent session: waiting first, then running, then unread. The interesting bit survives the fold.",
      ],
      note: [
        "That long-running job|can wait.",
        "It’s the other agent that needs you. Look for the amber mark before spending another minute watching a spinner.",
      ],
      demo: [
        "Fold a folder.|Keep the signal.",
        "Try the refunds worktree with Webhook retries inside. Its waiting mark moves up to the folder name.",
      ],
    },
  ],
  sidebar: [
    {
      topic: "branches",
      question: [
        "Refunds as in main, or refunds as in the PR?",
        "Open the worktree above the chat. The branch label and PR icon answer that one before the agent has to.",
      ],
      mechanics: [
        "The folder is the checkout.",
        "Sessions in the same worktree share a heading. Two worktrees from the same repo get two headings, with their own branch and git counts.",
      ],
      note: [
        "The session title can be a little lazy now.",
        "“Backport” means a lot more with a branch name above it. No need to rename every chat after the directory it’s already in.",
      ],
      demo: [
        "Find the five changed files.",
        "Start at feat/partial-refunds on the Loom side. Its ✱5 opens Changes for that worktree. The rounding branch has its own count.",
      ],
    },
    {
      topic: "pins",
      statement: [
        "Pin the spec here. Pin the checklist everywhere.",
        "A local pin stays above the ordinary sessions in its folder. A global pin lives above the folders, including the closed ones.",
      ],
      question: [
        "Will you want that chat on another branch?",
        "If it’s the release checklist, probably. Pin globally keeps it at the top. Use Pin for the spec that belongs with this worktree.",
      ],
      mechanics: [
        "Pinned rows don’t spend the row budget.",
        "Five sessions per folder means five ordinary rows. A locally pinned session gets its own spot above them.",
      ],
      note: [
        "Some chats outlive the branch you’re looking at.",
        "Keep the release checklist in Pinned and the refund spec inside refunds. Both are one click away when they’re relevant.",
      ],
      demo: [
        "Fold the folder. Keep the checklist.",
        "Right-click a session, pick Pin globally, then fold its old folder. Look above the worktrees for the pinned row.",
      ],
    },
  ],
  settings: [
    {
      topic: "prompt",
      question: [
        "What does Fix CI actually send?",
        "Edit its instruction and read the preview. The failing job goes with it either way.",
      ],
      mechanics: [
        "{{branch}} comes from the PR.",
        "Loom fills known placeholders when it sends the instruction. The check itself is attached separately.",
      ],
      note: [
        "Sometimes you want a reproduction before a patch.",
        "Say so in the prompt. You don’t have to paste the failing job in there too.",
      ],
      demo: [
        "Put {{count}} in the instruction.",
        "Try “Explain the {{count}} failure on {{branch}}.” Look one line down for the result.",
      ],
    },
    {
      topic: "layout",
      statement: [
        "Sometimes “most recent” is a filing system.",
        "Know the branch? Keep the folders. Only remember when you worked on it? Try most recent first.",
      ],
      question: [
        "Do you remember the branch, or just that it was five minutes ago?",
        "Folders are good for the first kind of memory. Most recent first works nicely for the other one.",
      ],
      mechanics: [
        "Same sessions, different sort.",
        "Switch to the flat list and Loom orders chats by last activity. The worktree moves from the heading to the end of each row.",
      ],
      note: [
        "After lunch, recency is a pretty good search term.",
        "Put the last active chat first. You still get its folder name when you need to check which branch you’re about to touch.",
      ],
      demo: [
        "Flatten this tree for a second.",
        "Change Session list below. Watch where “Partial refunds” lands, then switch back. There’s no Apply button to look for.",
      ],
    },
    {
      topic: "density",
      statement: [
        "Keep the stopwatch. Lose the timestamps.",
        "Switch off last activity time if the column of ages isn’t earning its space. Running timers and waiting marks keep their seats.",
      ],
      question: [
        "How much do you care that this ran 2h ago?",
        "You can hide that time without hiding the fact that another session is still running. They’re separate bits of information.",
      ],
      mechanics: [
        "Three rows means three unpinned rows.",
        "Sessions per folder sets the cutoff for Show more. Local pins stay above it, so a busy branch can still keep its spec in sight.",
      ],
      note: [
        "A laptop screen has opinions about row count.",
        "Show three ordinary sessions per folder for now. The older ones are behind Show more, not gone.",
      ],
      demo: [
        "Take one column out.",
        "Turn off Show last activity time, then compare an idle session with a running one. Only the idle age disappears.",
      ],
    },
  ],
  changes: [
    {
      topic: "lines",
      question: [
        "Why is this a fallback now?",
        "Point at the return statement and ask. The session gets the selected lines with the question, without a detour through a public PR comment.",
      ],
      mechanics: [
        "api.ts:16–17 is enough context to start.",
        "Select the gutter range. Explain asks for a read; Attach leaves the excerpt in your composer so you can write the question yourself.",
      ],
      note: [
        "“The other return statement” was a lousy line number.",
        "Drag across the one you mean. Loom sends that slice of the diff back to the session that was working on it.",
      ],
      demo: [
        "Ask about createOnce.",
        "Select the changed lines in api.ts and try Explain. Check the filename and range in the confirmation. You didn’t have to paste the handler.",
      ],
    },
    {
      topic: "staging",
      statement: [
        "The fix and the rename can have separate commits.",
        "Stage the useful hunk now. That ‘while I’m here’ refactor can stay in the working tree until you’ve decided what to call it.",
      ],
      question: [
        "Do you actually want the whole file in this commit?",
        "If only the cap belongs, stage that hunk or select the lines. Check Staged before writing the message.",
      ],
      mechanics: [
        "The index gets its own view.",
        "Unstaged shows what’s still in the working tree; Staged shows what the next commit will contain. Loom remembers the view for this session.",
      ],
      note: [
        "A focused commit starts before the commit message.",
        "Leave the unrelated edit unstaged. Draft has a much easier patch to describe when the index contains just the fix.",
      ],
      demo: [
        "Give one file a turn in Staged.",
        "Tick a file in Unstaged, then switch to Staged and find it there. For a smaller slice, hover a hunk back in the diff.",
      ],
    },
  ],
  prs: [
    {
      topic: "threads",
      question: [
        "Good catch, or just a different preference?",
        "Give the thread to Ask. You get the agent’s reading beside the PR before anyone changes a file or replies to the reviewer.",
      ],
      mechanics: [
        "Ask and Fix send different instructions.",
        "Ask assesses the thread without editing. The default Fix prompt asks for a patch, checks, a push, a reply and a resolution. Those prompts live in Settings.",
      ],
      note: [
        "A question mark is a poor reason to push a commit.",
        "Read the hunk first. Ask can check the reviewer’s premise; Reply is there if the answer turns out to be two sentences.",
      ],
      demo: [
        "Take the cap comment for a second opinion.",
        "Open Threads and choose Ask on the merchant-limit comment. Read the answer beside it before deciding whether there’s a fix to make.",
      ],
    },
    {
      topic: "checkout",
      statement: [
        "Leave your half-finished patch where it is.",
        "Run Review PR from a clean worktree. Loom checks out the requested PR there and opens its commits and threads in a new session.",
      ],
      question: [
        "Where can I check out #481 without disturbing this mess?",
        "Pick a clean folder and choose Review PR. A dirty one is refused, as is a branch that already lives in another worktree.",
      ],
      mechanics: [
        "gh pr checkout, with somewhere to read the result.",
        "Review PR uses gh to check out the branch. The session opens with the PR panel and Changes set to its commits against the PR base.",
      ],
      note: [
        "Reviewing somebody’s code shouldn’t start with hiding yours.",
        "Leave the working tree with your edits alone. Choose a clean folder for the review; Loom won’t quietly move an occupied branch.",
      ],
      demo: [
        "Bring a PR number.",
        "From a clean folder’s menu choose Review PR, then enter its number or paste the URL. When the session opens, compare its branch with the PR header.",
      ],
    },
  ],
  keyboard: [
    {
      topic: "search",
      question: [
        "Was ‘rounding’ the chat name or the branch?",
        "Type it anyway. Sessions looks at the title, folder and branch. Enter opens the first match.",
      ],
      mechanics: [
        "#481 works as a search, too.",
        "In Sessions, a PR number finds the folder with that pull request. A plain string matches titles, branches and folder names.",
      ],
      note: [
        "A partial memory makes a fine query.",
        "You don’t need to remember checkout-api-fx-rounding in full. A few letters will get you to a row; use the arrows if there’s more than one.",
      ],
      demo: [
        "Try it without touching the sidebar.",
        "Focus the Sessions demo, type refund and hit Enter. Next time you open the pop-up, the search starts empty.",
      ],
    },
    {
      topic: "queue",
      statement: [
        "Start with the agents waiting on you.",
        "Active puts requests for an answer first, then running jobs, then unread results. Chats with nothing new can sit this one out.",
      ],
      question: [
        "Back from coffee. Which chat first?",
        "Open Active. An amber row wants a human; a running timer usually doesn’t. Enter opens whichever row you pick.",
      ],
      mechanics: [
        "Active is a filter with a pecking order.",
        "Waiting, running, unread. The number on the tab counts the sessions that made the cut.",
      ],
      note: [
        "You don’t have to visit all the spinners.",
        "Answer the waiting session and let the long job keep its timer. Active is the short list for this pass.",
      ],
      demo: [
        "Compare All with Active.",
        "Focus the pop-up and switch tabs. The old idle chats drop out. Arrow to a waiting row and press Enter.",
      ],
    },
  ],
  details: [
    {
      topic: "fork",
      question: [
        "Was the investigation good but the next prompt wrong?",
        "Fork at that prompt. Its text is yours to edit before sending.",
      ],
      mechanics: [
        "History stops before the chosen message.",
        "Earlier exchanges go into the fork. The chosen prompt goes into its composer.",
      ],
      note: ["Keep the diagnosis. Skip the detour.", "The original chat keeps going in its own tab."],
      demo: ["Fork at “Patch the handler.”", "Change the draft, then go back and check the source."],
    },
    {
      topic: "drafts",
      statement: ["One untitled session is plenty.", "Press + twice. Count the drafts."],
      question: ["Didn’t I already open an empty chat?", "Hit +. The empty row lights up."],
      mechanics: ["An unused session satisfies +.", "Same worktree, same draft, no extra row."],
      note: ["The spare still works.", "Leave Untitled session empty. + will find it again."],
      demo: ["Start in Refund tests.", "Click + and watch which chat opens."],
    },
    {
      topic: "hidden",
      statement: ["The backport can sit this week out.", "Hide release-2.4. Show puts it back."],
      question: ["Off the screen or off the disk?", "Hide folder only changes what Loom lists and checks."],
      mechanics: [
        "Hidden folders skip the git checks, too.",
        "Restore the folder in Settings › Loom › Hidden folders.",
      ],
      note: ["Keep the directory your shell is sitting in.", "Park its sidebar row until the next backport."],
      demo: ["Park one folder, then get it back.", "Try Hide folder, then Show."],
    },
  ],
  install: [
    {
      topic: "setup",
      question: [
        "Where does OpenCode look for the plugin?",
        "Wherever you cloned it. Run bun install there and put the absolute folder path in the plugins list in opencode.jsonc.",
      ],
      mechanics: [
        "plugins takes the checkout path.",
        "The repo includes the compiled desktop bundle. Install its dependencies, add the local path to your config and leave Desktop running.",
      ],
      note: [
        "You can leave the build instructions for another day.",
        "For an install, clone plus bun install is enough on the repo side. Register that folder with OpenCode and try Sessions.",
      ],
      demo: [
        "Use a real path for this bit.",
        "Clone the repo, run bun install and copy the checkout’s absolute path into the config example. Open Sessions in Desktop to check it loaded.",
      ],
    },
    {
      topic: "needs",
      statement: [
        "git for the branches. gh for the PRs.",
        "Use Desktop’s built-in local server and keep git on PATH. Sign in with the GitHub CLI when you want checks and threads from github.com.",
      ],
      question: [
        "Do I need to log in just to see my branches?",
        "Loom doesn’t have an account to log into. Local git handles the worktrees. gh needs its own sign-in for the GitHub features.",
      ],
      mechanics: [
        "Local sessions stay local.",
        "The sidebar reads the built-in server’s sessions and asks git about their checkouts. gh supplies PR data for github.com origins.",
      ],
      note: [
        "Your non-GitHub afternoon still works.",
        "Local branches, sessions and diffs don’t depend on gh. You can sort out GitHub authentication when a review actually turns up.",
      ],
      demo: [
        "Try the local half first.",
        "Install Loom and open a worktree with a changed file. Inspect its diff. Add a signed-in gh later if you want the PR panel as well.",
      ],
    },
  ],
  "tour-open": [
    {
      topic: "branches",
      question: [
        "Where did the|refund patch land?",
        "Two agents share a repo. Let’s see which checkout actually has the edit.",
      ],
      mechanics: [
        "One origin.|Two worktrees.",
        "The sessions inherit their checkout’s folder in the sidebar. Follow the refunds one through to its PR.",
      ],
      note: [
        "It was the other|refund chat.",
        "The title got us close. The branch name would have saved the round trip.",
      ],
      demo: [
        "Pick a chat.|Follow its branch.",
        "Keep “Partial refunds” in mind. We’ll find it in the flat list and again under its worktree.",
      ],
    },
    {
      topic: "attention",
      statement: [
        "An agent has|a question.",
        "Three runs are easy to leave alone. The waiting one needs an answer before it can do anything else.",
      ],
      question: [
        "Hang on,|was it my turn?",
        "Look for the session’s waiting mark. It separates an agent asking permission from a job still running.",
      ],
      mechanics: [
        "A folder can|carry a status.",
        "Loom shows the most urgent mark from the sessions inside, even with the worktree folded.",
      ],
      note: ["A spinner isn’t|a summons.", "The amber mark is the interesting one. We’ll follow it back to the chat."],
      demo: [
        "Watch|Webhook retries.",
        "That session needs a human. See whether you can still spot it once its folder is closed.",
      ],
    },
  ],
  "tour-flat": [
    {
      topic: "branches",
      question: [
        "Which C has the refunds patch?",
        "Find the title first. Now try naming its branch using just this list.",
      ],
      mechanics: [
        "The letter is keyed to the project.",
        "A second worktree of checkout-api gets another C. That’s how two different checkouts end up looking alike.",
      ],
      note: [
        "“Partial refunds” sounded specific at the time.",
        "It tells you what the conversation was about. It leaves out where the agent wrote the code.",
      ],
      demo: [
        "Trace one row back to disk.",
        "Pick “Round sub-cent deltas.” See how far the project letter gets you toward its worktree.",
      ],
    },
    {
      topic: "git",
      statement: [
        "Somewhere in here is an unpushed commit.",
        "The flat rows list conversations. None of them says which checkout is ahead.",
      ],
      question: [
        "Which checkout is behind its upstream?",
        "There isn’t enough git information in a project initial to tell. First you’d have to find the branch.",
      ],
      mechanics: [
        "One project letter, several git states.",
        "Each checkout has its own changes and upstream counts. The C badge is identical for all of them.",
      ],
      note: [
        "A session title makes a poor git status.",
        "“Webhook retries” might be clean or five files deep. The title can’t settle it.",
      ],
      demo: [
        "Find something you could safely push.",
        "Read the list. Which branch, how many outgoing commits, and from which worktree? Hold those questions for the next slide.",
      ],
    },
  ],
  "tour-folders": [
    {
      topic: "branches",
      question: [
        "Which folder gets you to PR #481?",
        "Find the refund chat in the right-hand tree and look one row up at its branch.",
      ],
      mechanics: [
        "Same session data, grouped by worktree.",
        "The branch and git counts belong to the folder. The conversations that ran there sit underneath.",
      ],
      note: [
        "You can stop putting branch names in chat titles.",
        "The containing folder already says feat/partial-refunds.",
      ],
      demo: [
        "Fold refunds. Leave rounding open.",
        "Watch which rows disappear. The folders follow checkouts, not the first word of a chat title.",
      ],
    },
    {
      topic: "pins",
      statement: [
        "The checklist gets a permanent row.",
        "Global pins sit above the worktrees. The pinned refund spec stays inside its own folder.",
      ],
      question: [
        "Do you need this on every branch?",
        "Use Pin globally for the shared checklist. An ordinary Pin will do for a branch-specific spec.",
      ],
      mechanics: [
        "Two pin scopes, no new session.",
        "One changes the row’s place in its folder; the other gives it a spot above all the folders.",
      ],
      note: [
        "A release checklist doesn’t care which branch is open.",
        "That’s a good candidate for the global Pinned section.",
      ],
      demo: [
        "Right-click the session you keep looking for.",
        "Pin it, then compare its position with the global release checklist at the top.",
      ],
    },
  ],
  "tour-status": [
    {
      topic: "attention",
      question: [
        "Still running, or waiting for a yes?",
        "Check the mark on the folded worktree. A timer and an amber exclamation mean different things.",
      ],
      mechanics: [
        "Waiting wins the folder slot.",
        "If one session is running and another needs permission, the collapsed folder shows the waiting mark.",
      ],
      note: [
        "Out of sight shouldn’t mean blocked until lunch.",
        "Fold the refunds folder. Its agent’s question is still visible beside the name.",
      ],
      demo: [
        "Make the amber mark move.",
        "Close the folder containing Webhook retries, then open it again. Follow the mark between folder and session.",
      ],
    },
    {
      topic: "queue",
      statement: [
        "Answer the question before checking the stopwatch.",
        "Waiting comes first; running comes next. An unread result can wait its turn.",
      ],
      question: [
        "Two marks, one free minute. Which one?",
        "Open the waiting session. The running one already has something to do.",
      ],
      mechanics: [
        "Waiting, running, unread. In that order.",
        "A closed folder gets the highest-priority mark inside it. Active uses that same order for sessions.",
      ],
      note: [
        "Unread doesn’t necessarily mean urgent.",
        "A finished run has a dot. An agent that can’t continue without you has an amber mark.",
      ],
      demo: [
        "Read the legend, then close the worktree.",
        "Predict which mark the folder will keep. Open it to check your answer.",
      ],
    },
  ],
  "tour-git": [
    {
      topic: "git",
      question: [
        "If I click ↑ here, which branch goes up?",
        "The one under that folder. Your currently open session doesn’t set the working directory for the push.",
      ],
      mechanics: [
        "↓ is git pull. ↑ is git push.",
        "Both run in the selected worktree with your git config. ✱ opens its changes instead.",
      ],
      note: [
        "Check the branch before clicking the arrow.",
        "It’s right beside the count, which is a convenient place for a last look.",
      ],
      demo: [
        "Read one folder as a git command.",
        "Take its directory, its branch and the arrow you’d click. You now know where the command will run.",
      ],
    },
    {
      topic: "progress",
      statement: [
        "The window can go. The pull can finish.",
        "Dismiss progress and use another session while git runs in the background.",
      ],
      question: [
        "Does closing this cancel the pull?",
        "No. Close the progress window when you want the screen space back.",
      ],
      mechanics: [
        "One git operation per folder.",
        "The in-flight pull keeps its place even after its progress window closes.",
      ],
      note: [
        "Receiving objects isn’t much of a spectator sport.",
        "Leave git to it and switch to the session that asked for permission.",
      ],
      demo: [
        "Check the progress card’s subtitle.",
        "It names the checkout and branch. That operation stays there when you leave the window.",
      ],
    },
  ],
  "tour-settings": [
    {
      topic: "prompt",
      question: [
        "If you rewrite the prompt, who brings the logs?",
        "The action still attaches the failed check. Try deleting the branch placeholder.",
      ],
      mechanics: [
        "Template in, concrete branch out.",
        "Watch {{branch}} turn into feat/flag-cache below the instruction.",
      ],
      note: [
        "Your repo’s definition of ‘fix’ goes here.",
        "Ask for a failing test first. The evidence stays attached.",
      ],
      demo: ["Make Fix CI ask for a diagnosis.", "Edit the sample, read its expanded text, then reset it."],
    },
    {
      topic: "layout",
      statement: [
        "Sort by “I was just there.”",
        "Switch to most recent first. The folder name stays on each session row.",
      ],
      question: [
        "Where did the branch grouping go?",
        "Switch to most recent first. The worktree is still named at the end of each row.",
      ],
      mechanics: [
        "Change the grouping, keep the sessions.",
        "Folders collect chats by checkout. Flat mode sorts those same chats by recent activity.",
      ],
      note: [
        "Sometimes you know when better than where.",
        "Use the recent list for that lookup. The grouped view is one setting away.",
      ],
      demo: [
        "Keep an eye on the refund chat.",
        "Flip Session list to most recent first and back. See which piece of the folder heading travels with it.",
      ],
    },
    {
      topic: "density",
      statement: [
        "The idle ages are optional.",
        "Turn them off and the running timers stay. Being active earns a few extra pixels.",
      ],
      question: [
        "Which numbers disappear with last activity time?",
        "Try the switch. Check an idle chat, a running chat and the counts under a branch.",
      ],
      mechanics: [
        "Activity age and elapsed run time are separate.",
        "The time setting hides the former. It leaves running, waiting and unread indicators alone.",
      ],
      note: [
        "A pinned row isn’t one of your five.",
        "Lower Sessions per folder and look at the pinned spec. It gets to stay above the cutoff.",
      ],
      demo: [
        "Give each folder three ordinary rows.",
        "Change Sessions per folder to 3. Open Show more on a busy worktree to reach the others.",
      ],
    },
  ],
  "tour-diffs": [
    {
      topic: "diff",
      question: [
        "Where did the refund calculation go?",
        "Take the link at line 38. The added block has the same three lines.",
      ],
      mechanics: [
        "One block, two line ranges.",
        "Loom pairs the removed and added runs within the file. The jump works in both directions.",
      ],
      note: [
        "Red plus green can mean ‘moved.’",
        "No need to review the same calculation twice. Check the destination.",
      ],
      demo: ["Jump from L38 to L82.", "Read the signs and line numbers, then take the return trip."],
    },
    {
      topic: "noise",
      statement: [
        "Let the rename miss this commit.",
        "Stage just the refund cap. Both edits live in limits.ts; only one belongs in the index.",
      ],
      question: ["Do both hunks fit the subject line?", "Stage the fix and leave the naming conversation for later."],
      mechanics: [
        "Half-staged is a perfectly good file state.",
        "The index can hold one hunk while the working tree keeps both edits.",
      ],
      note: ["“And also” is usually another commit.", "You can leave the tidy-up in the working tree."],
      demo: ["Give just the cap a turn in Staged.", "Read the counter, then Undo the last hunk action."],
    },
  ],
  "tour-lines": [
    {
      topic: "lines",
      question: [
        "What changed between create and createOnce?",
        "Select those lines in api.ts and ask the session. It gets the hunk you’re looking at.",
      ],
      mechanics: [
        "The gutter supplies the range.",
        "Ask agent passes the selected code to this chat. Comment on PR, when available, posts to GitHub instead.",
      ],
      note: ["Save yourself one clipboard round trip.", "Explain already knows which file and lines you selected."],
      demo: [
        "Put lines 16–17 in the question.",
        "Drag across their numbers, choose Ask agent and ask what happens on a retry.",
      ],
    },
    {
      topic: "staging",
      statement: ["Take the fix. Leave the tidy-up.", "Stage a hunk now and check Staged before you commit."],
      question: [
        "Would both edits fit in the same commit message?",
        "If the second needs an ‘and also,’ leave it unstaged for now.",
      ],
      mechanics: [
        "Staged is the index.",
        "Stage a hunk from Unstaged and switch views. You can inspect exactly what will go into the commit.",
      ],
      note: [
        "A file checkbox is a fairly broad yes.",
        "Use the hunk control for a smaller yes, or pick individual lines.",
      ],
      demo: [
        "Find the small stage button.",
        "Hover a hunk, stage it and look for Undo. A file checkbox would take the whole file.",
      ],
    },
  ],
  "tour-pr-tools": [
    {
      topic: "reviewPath",
      question: [
        "What if a reply lands mid-sentence?",
        "Type in the draft, then receive a follow-up. Your sentence stays put.",
      ],
      mechanics: [
        "New and resolved are different flags.",
        "Mark seen clears the new marker. It doesn’t resolve the thread or send the draft.",
      ],
      note: ["You don’t have to race the next poll.", "Finish your sentence while the reviewer adds theirs."],
      demo: ["Leave a reply half written.", "Receive the follow-up on cache.ts:18, then mark it seen."],
    },
    {
      topic: "ci",
      statement: [
        "Two green jobs can sit this one out.",
        "Checks leaves the failing expiry test in view. Fix CI asks the agent to investigate it.",
      ],
      question: [
        "What’s red if the bundle builds?",
        "The flag-expiry test. Expand the passed checks to see what the build actually proved.",
      ],
      mechanics: [
        "2/3 passed. One job to inspect.",
        "Passing jobs fold together. The failing check keeps its log link in the PR panel.",
      ],
      note: [
        "TypeScript has no opinion on yesterday’s flag.",
        "The cached value has the right type. It’s the expiry test that minds.",
      ],
      demo: [
        "Unfold the green checks.",
        "Find tsc and bundle. Fold them back up; the expiry failure hasn’t gone anywhere.",
      ],
    },
  ],
  "tour-pr": [
    {
      topic: "threads",
      question: [
        "Could the reviewer be right about DEFAULT_CAP?",
        "Ask the agent to read the thread before asking it to change the implementation.",
      ],
      mechanics: [
        "Ask reads. Fix asks for a patch.",
        "The default Fix instruction also asks for checks, a push, a reply and a resolution. Pick deliberately.",
      ],
      note: [
        "“Maybe” isn’t a commit message yet.",
        "Use Ask on the cap thread. You can decide what to patch once you’ve read the answer.",
      ],
      demo: [
        "Give the cap thread to Ask.",
        "Watch the adjacent session for its answer. The code stays put while you read.",
      ],
    },
    {
      topic: "checkout",
      statement: [
        "Get onto the reviewer’s actual branch.",
        "Review PR checks out the pull request and opens its commits beside the threads.",
      ],
      question: [
        "Am I reviewing #481 or my local main?",
        "Read the branch in the PR header. Start Review PR from a clean folder to put the code there, too.",
      ],
      mechanics: [
        "The PR base is the comparison point.",
        "Review PR opens Changes on the PR’s commits, including a PR that targets a release branch rather than main.",
      ],
      note: [
        "The dirty checkout can keep its afternoon.",
        "Start the review from a clean folder. Loom won’t move a branch out of an occupied worktree.",
      ],
      demo: [
        "Match the branch to the PR number.",
        "Click the +/− count on #481. Pick a commit, then switch back to the thread.",
      ],
    },
  ],
  "tour-checkout": [
    {
      topic: "requestedPR",
      question: [
        "Is #1131 checked out anywhere?",
        "Start with Review requested. The row says where the branch lives, or that it still needs a checkout.",
      ],
      mechanics: [
        "main → feat/flag-cache",
        "Review PR checks the clean folder, runs the checkout and opens a session on the selected branch.",
      ],
      note: [
        "The PR number is a perfectly good starting point.",
        "You don’t have to remember the branch name. Watch it turn up in the title bar after checkout.",
      ],
      demo: [
        "Pick the request marked “Not checked out.”",
        "Open #1131, switch to its PR panel, then Ask about the cache hit.",
      ],
    },
    {
      topic: "reviewCommits",
      statement: [
        "One commit for the cache, one for the test.",
        "Open the review. In Git changes, switch between the two commits against main.",
      ],
      question: [
        "Which commit actually added the early return?",
        "Pick Cache flag reads. The test file belongs to the other commit.",
      ],
      mechanics: [
        "The review starts in Commits.",
        "Changes compares the checked-out PR with its base. All commits shows both files; a single commit narrows the patch.",
      ],
      note: [
        "A green cache-hit test only tells half the story.",
        "Read the test commit, then the source commit. Look for the expiry check the reviewer was expecting.",
      ],
      demo: [
        "Read just the test commit.",
        "Choose Cover a cache hit in Changes. Back on #1131, View Changes brings both commits back.",
      ],
    },
  ],
  "tour-ci": [
    {
      topic: "ci",
      question: [
        "The bundle built. Why is CI red?",
        "Open Logs on the expiry job. A cached true came back where the test expected false.",
      ],
      mechanics: [
        "The failed job goes with the prompt.",
        "Fix CI gives the agent the branch and failing check. Follow the log read, patch and test run in the session.",
      ],
      note: [
        "A stale boolean still typechecks.",
        "The interesting evidence is in the expiry job. The two passing checks can stay folded.",
      ],
      demo: [
        "Read the assertion before clicking Fix CI.",
        "Watch the session check its branch, then look for the new run in Checks.",
      ],
    },
    {
      topic: "expiryFix",
      statement: [
        "Make the cache hit check the clock.",
        "Run Fix CI. The new guard serves fresh entries and lets an expired one fall through.",
      ],
      question: [
        "Does a local pass mean the PR is green?",
        "Watch the tests, the push and the queued checks. The green count belongs to the remote rerun.",
      ],
      mechanics: [
        "hit.expiresAt > Date.now()",
        "The agent adds the guard at cache.ts:18, checks it locally and pushes. Read the log again after CI finishes.",
      ],
      note: [
        "Yesterday’s flag had the right type.",
        "The patch changes when the cache may answer. It doesn’t change the boolean in the assertion.",
      ],
      demo: [
        "Follow the red check all the way back.",
        "Click Fix CI, read the two-line patch, then open the passing log. Replay puts the failure back.",
      ],
    },
  ],
  "tour-keys": [
    {
      topic: "search",
      question: [
        "What if all you have is #481?",
        "Search for that PR number in Sessions. The matching worktree is enough to get you back.",
      ],
      mechanics: [
        "Typing selects the first match.",
        "Enter opens it. Down then Enter opens the next one if the first ‘refund’ wasn’t yours.",
      ],
      note: [
        "Leave the mouse where it is.",
        "A fragment of a branch name works just as well as a fragment of the chat title.",
      ],
      demo: [
        "Type rounding in the pop-up.",
        "Look at the highlighted row before pressing Enter. That’s the session you’ll open.",
      ],
    },
    {
      topic: "queue",
      statement: [
        "Active is the shorter reading list.",
        "It keeps waiting, running and unread sessions. The idle ones are still in All.",
      ],
      question: [
        "Did that chat disappear or just finish being interesting?",
        "Compare Active with All. A read, idle session belongs in the second list.",
      ],
      mechanics: [
        "Active sorts by what needs attention.",
        "Waiting rows first, running rows next, unread rows after that. The tab count is for this filtered list.",
      ],
      note: [
        "The tab with a count is a good place to come back to.",
        "Start with the waiting rows. The timers can keep counting while you answer.",
      ],
      demo: [
        "Switch to Active without leaving the keys.",
        "Focus the pop-up and press Tab to switch to Active. Arrow to a row and hit Enter.",
      ],
    },
  ],
  "tour-details": [
    {
      topic: "fork",
      question: ["Can you take another run at just that prompt?", "Fork there. The earlier conversation comes along."],
      mechanics: [
        "Before the prompt, not after it.",
        "The selected message starts as editable composer text in the fork.",
      ],
      note: [
        "The first attempt can keep its history.",
        "Take the useful part into a new session and try a different instruction.",
      ],
      demo: ["Compare the second and third fork points.", "Look at the history above the unsent draft in each fork."],
    },
    {
      topic: "drafts",
      statement: ["There’s an empty one we can use.", "Hit + on checkout-api. Still just two sessions."],
      question: ["Did + really need to make another Session?", "Watch the two rows when you press it."],
      mechanics: ["Reuse is scoped to the worktree.", "+ looks for a spare in this folder."],
      note: ["A blank composer is still good tomorrow.", "One click puts you back in it."],
      demo: ["Count the empty chats.", "Try + twice in checkout-api."],
    },
    {
      topic: "hidden",
      statement: ["Keep the release checkout offstage.", "Hide it now. Show it when the backport lands."],
      question: ["Where did release-2.4 go?", "Into Hidden folders. Its files haven’t moved."],
      mechanics: ["Hide is a Loom setting.", "Show reverses it under Settings › Loom › Hidden folders."],
      note: ["A quiet release branch doesn’t need a permanent row.", "No fresh clone needed when it comes back."],
      demo: ["Put a worktree away for a minute.", "Watch the release row disappear, then click Show."],
    },
  ],
  "tour-install": [
    {
      topic: "setup",
      question: [
        "What replaces /absolute/path here?",
        "The path to the repo you just cloned and ran bun install in. Use your checkout, not the sample string.",
      ],
      mechanics: [
        "The desktop bundle ships in the repo.",
        "Install dependencies and register the folder in plugins. A separate compile step isn’t part of this install.",
      ],
      note: ["Leave Desktop open for this bit.", "It picks up the config change without a restart."],
      demo: [
        "Read the two snippets left to right.",
        "First make the checkout usable; then tell OpenCode where it lives.",
      ],
    },
    {
      topic: "needs",
      statement: [
        "git is required. gh is for review.",
        "A local worktree doesn’t need a GitHub login to have a branch or a diff.",
      ],
      question: [
        "Will the sidebar work before gh auth login?",
        "Yes. Use Desktop’s local server and git. Sign in with gh when you want GitHub pull requests.",
      ],
      mechanics: [
        "Two CLIs, two jobs.",
        "git supplies local branch state. gh talks to github.com for the PR tab and panel.",
      ],
      note: [
        "Your first test can be entirely about local code.",
        "Open a changed file from ✱. Leave the GitHub integration for your next review.",
      ],
      demo: [
        "Check which half you need.",
        "For worktrees, check git is on PATH. For review threads, check that gh is signed in as well.",
      ],
    },
  ],
  "tour-close": [
    {
      topic: "firstRun",
      question: [
        "Where would you look|for your last patch?",
        "Try that worktree first. See if its chat and its diff are where you expected.",
      ],
      mechanics: [
        "A useful first test:|one changed file.",
        "Open its folder, then ✱. The diff should belong to precisely that checkout.",
      ],
      note: [
        "Your own messy repo|is a better demo.",
        "Pick the branch with the unfinished fix. You already know what ought to be there.",
      ],
      demo: [
        "Find your chat.|Open its diff.",
        "Use the worktree you left half-finished. That’s enough to try the sidebar on real code.",
      ],
    },
    {
      topic: "setup",
      statement: [
        "One local plugin.|Your usual repo.",
        "The install steps have the clone command and the config entry. Your existing sessions are already in Desktop.",
      ],
      question: [
        "Got a checkout|to try it on?",
        "Head back to Installation. Clone Loom, install its dependencies and register its folder.",
      ],
      mechanics: [
        "A folder path|in plugins.",
        "Desktop loads the built bundle from that checkout. The install slide has the exact config shape.",
      ],
      note: [
        "You can keep|this session open.",
        "Loom loads without restarting Desktop. Go back to the two install snippets when you’re ready.",
      ],
      demo: [
        "Take the two snippets|back to your editor.",
        "Use Installation for the clone command and config entry, then open Sessions to check the result.",
      ],
    },
  ],
}
