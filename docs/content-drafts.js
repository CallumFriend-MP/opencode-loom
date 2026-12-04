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
      "The C beside “Round sub-cent deltas” tells you the repo. In the worktree sidebar, the same chat sits under fix/fx-rounding, beside that checkout’s git counts.",
    steps: [
      "Find “Round sub-cent deltas” in the flat list.",
      "Look for the rounding worktree on the Session status slide.",
      "Read the branch and counts on its folder row.",
    ],
  },
  lines: {
    label: "Give the question line numbers",
    example:
      "“Why the fallback?” could mean three different returns. Select the one with merchant.refundCap, then ask. The agent gets the file and the selected code; nobody on GitHub gets a comment while you’re figuring it out.",
    steps: [
      "Choose Ask about lines. Click a gutter number, or drag to include the next line.",
      "Choose Explain for a quick read, or Ask agent to phrase the question yourself.",
      "Read the quoted lines and answer in Session. Git changes takes you back to the patch.",
    ],
  },
  staging: {
    label: "What goes in this commit",
    example:
      "Two refund changes landed in the same file. Stage just the cap hunk. Staged shows that change; Unstaged keeps the remaining-balance calculation.",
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
      "You’ve been asked to review #1131 with three local edits on main. Pick a review worktree or create one. Your edits stay where they are; the PR opens beside its commits in the review session.",
    steps: [
      "Paste the sample link into Sessions → PRs and choose Review #1131.",
      "Pick the clean review worktree or New worktree.",
      "Read the PR first. Click its line counts to inspect the commits.",
    ],
  },
  reviewPath: {
    label: "Keep the draft through a refresh",
    example:
      "You’re halfway through answering the merchant-cap question on #481 when a follow-up arrives. The new comment gets a badge; your unsent words are still in the box.",
    steps: [
      "Choose Review threads and start a reply on limits.ts:42.",
      "Refresh the review. Check that your words survived.",
      "Mark it seen. The thread stays open.",
    ],
  },
  mergeReady: {
    label: "Merge an approved change",
    example:
      "The receipt-ID fix has two passing checks and an approval. Inspect the one-line diff in #482, then choose how it lands on main.",
    steps: [
      "Choose Ready to merge and click the line count on #482.",
      "Return to the PR tab and open Merge.",
      "Choose a merge method and confirm. The local worktree stays on fix/receipt-id.",
    ],
  },
  ci: {
    label: "Read the red job first",
    example:
      "The types check and the bundle builds. The expiry test still fails. Fix CI gives the agent the failing check to investigate on the PR’s branch.",
    steps: [
      "Find tests / flag expiry under Checks.",
      "Choose Show 2 passed checks to see what succeeded.",
      "Follow Fix CI from the failed job into the session.",
    ],
  },
  requestedPR: {
    label: "Take the requested review",
    example:
      "web-app is on main with local edits. Find #1131 in the Review PR popup and choose web-app-pr. The review opens on feat/flag-cache and main keeps its edits.",
    steps: [
      "Read the starting branch in web-app.",
      "Open Review PR in web-app and select #1131.",
      "Choose a clean worktree. Check the folder and branch in the title bar.",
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
  verdict: {
    label: "Review the new push",
    example:
      "You marked both files viewed. The author fixed cache.ts after that. Pull the commit: the test stays viewed, and cache.ts tells you it changed.",
    steps: [
      "In #1131, open the line counts and mark cache.ts viewed.",
      "Simulate a push, switch to #1131 and pull.",
      "Read the changed file before approving or requesting changes.",
    ],
  },
  authorReview: {
    label: "Answer a requested change",
    example:
      "All three jobs passed on #481. The reviewer still wants to know why every merchant gets the same cap. Ask the agent, then decide whether the thread needs a reply or a patch.",
    steps: [
      "Find the reason for the red PR dot.",
      "Compare Ask, Fix and replying yourself.",
      "Read the merge options after approval.",
    ],
  },
  ticketPatch: {
    label: "Follow a ticket to its patch",
    example:
      "The ticket says a refund over the cap should fail. The agent made the comparison before currency conversion. Ask about that line before committing it.",
    steps: [
      "Find the worktree for the ticket.",
      "Read the selected refund lines in Changes.",
      "Stage the fix, then ask the agent to open the PR.",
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
  prompt: {
    label: "Change what the agent is asked to do",
    example:
      "You want a reproduction before a patch. Rewrite the Fix CI instruction. Loom fills in the branch and attaches the failed check even if your prompt never mentions a test.",
    steps: [
      "Edit the sample Fix CI instruction.",
      "Include {{count}} or {{branch}} and save the prompt.",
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

// A missing short version uses the block's original heading and lead.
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
      statement: [
        "C is doing a lot of work here.",
        "Every checkout of checkout-api gets the same C in the flat list. On the Loom side, “Partial refunds” sits under feat/partial-refunds. That’s the checkout with five changed files.",
      ],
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
      statement: [
        "Your repo, your Fix CI prompt.",
        "Ask for a failing test first. The branch name fills itself in; the check still goes with the request.",
      ],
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
        "The cap and the balance can have separate commits.",
        "Choose Stage file by file. Stage the merchant-cap hunk in limits.ts and leave the remaining-balance calculation in the working tree.",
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
        "Run Review PR and pick a worktree. The review starts on the PR; its commits are in the next tab.",
      ],
      question: [
        "Where can I check out #481 without disturbing this mess?",
        "Pick another worktree or create one. If the branch already has a worktree, Loom offers that one first, even with local edits.",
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
      statement: [
        "Type the bit you remember.",
        "Open Sessions, type “rounding,” press Enter. A session title, branch name or PR number will do.",
      ],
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
      note: ["Start with an issue.|Finish with a reviewed change.", ""],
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
      statement: ["Somewhere in here is an unpushed commit.", ""],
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
  "tour-settings": [
    {
      topic: "prompt",
      question: [
        "If you rewrite the prompt, who brings the logs?",
        "The action still attaches the failed check. Try deleting the branch placeholder.",
      ],
      mechanics: [
        "Template in, concrete branch out.",
        "Loom fills in {{branch}} when it sends the instruction to the session.",
      ],
      note: [
        "Your repo’s definition of ‘fix’ goes here.",
        "Ask for a failing test first. The evidence stays attached.",
      ],
      demo: ["Make Fix CI ask for a diagnosis.", "Edit the prompt under Agent prompts, save it, then reset it."],
    },
    {
      topic: "layout",
      statement: [
        "Sort by “I was just there.”",
        "Switch to most recent first. The folder name stays on each session row.",
      ],
      question: ["Make it your own.", ""],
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
      demo: ["Your new favorite diff viewer.", ""],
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
        "In Review threads, start a reply on #481 and refresh the review. Your sentence stays put.",
      ],
      mechanics: [
        "New and resolved are different flags.",
        "Mark threads seen clears the new marker. It doesn’t resolve the thread or send the draft.",
      ],
      note: ["You don’t have to race the next poll.", "Finish your sentence while the reviewer adds theirs."],
      demo: ["Leave a reply half written.", "Refresh the thread on limits.ts:42, then mark the follow-up seen."],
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
    {
      topic: "mergeReady",
      statement: [
        "The reviewer approved. What ships?",
        "Choose Ready to merge and inspect the receipt-ID change on #482 before merging.",
      ],
      question: ["What’s going into main?", "Click +1 −1 on #482 to check the receipt-ID change before merging."],
      mechanics: [
        "Approval and checks clear the merge.",
        "Open Merge to choose the method, edit the commit title, or delete the remote branch.",
      ],
      note: ["The checkout stays put.", "Merging updates the PR on GitHub. The local worktree keeps its branch."],
      demo: [
        "Ship the receipt-ID fix.",
        "Choose Ready to merge, inspect the diff, and confirm the merge. Replay brings the approved PR back.",
      ],
    },
    {
      topic: "threads",
      question: ["From checkout to merge.", ""],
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
        "Pick a clean worktree or create one. If the branch already has a worktree, open the review there.",
      ],
      demo: [
        "Match the branch to the PR number.",
        "Click the +/− count on #481. Pick a commit, then switch back to the thread.",
      ],
    },
    {
      topic: "requestedPR",
      statement: ["You’re on main. The review isn’t.", "Choose Check out a PR and pick a clean worktree for #1131."],
      question: [
        "Is #1131 checked out anywhere?",
        "Open Review PR in web-app and select #1131. The worktree picker shows the branch and local edits in each folder.",
      ],
      mechanics: [
        "main → feat/flag-cache",
        "Review PR checks the clean folder, runs the checkout and opens a session on the selected branch.",
      ],
      note: [
        "The PR number is a perfectly good starting point.",
        "You don’t have to remember the branch name. Watch it turn up in the title bar after checkout.",
      ],
      demo: ["Find #1131 in the popup.", "Choose a clean worktree, then Ask about the cache hit in the PR panel."],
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
        "The commits are one tab over.",
        "Changes compares the checked-out PR with its base. All commits shows both files; a single commit narrows the patch.",
      ],
      note: [
        "A green cache-hit test only tells half the story.",
        "Read the test commit, then the source commit. Look for the expiry check the reviewer was expecting.",
      ],
      demo: [
        "Read just the test commit.",
        "Choose Cover a cache hit in Changes. Back on #1131, click the line count to bring both commits back.",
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
  "tour-review-flow": [
    {
      topic: "verdict",
      question: [
        "Which file changed since I looked?",
        "Pull the expiry fix in #1131. The test you already read can stay folded.",
      ],
      mechanics: [
        "Review against the PR head.",
        "A new push disables line comments on the old patch. Pull before posting.",
      ],
      note: ["Viewed means that version of the file.", "A new push can put cache.ts back on your reading list."],
      demo: [
        "Review the expiry fix.",
        "Try the sample link, pick a worktree and mark cache.ts viewed. Simulate the push and pull it.",
      ],
    },
    {
      topic: "checkout",
      statement: [
        "One link, one worktree.",
        "Open #1131 in a worktree that can take the review. Your edits on main stay put.",
      ],
      question: ["Which checkout gets the review?", "Use the worktree picker to see where the branch can go."],
      mechanics: ["The PR opens first.", "Git changes opens in the next tab with the commits against the PR base."],
      note: [
        "A review doesn’t need your stash.",
        "A clean review worktree keeps the half-written patch out of the way.",
      ],
      demo: [
        "Start with the link from chat.",
        "Try the sample link and press Enter. Pick a worktree, then read Description.",
      ],
    },
  ],
  "tour-author-flow": [
    {
      topic: "authorReview",
      question: [
        "Green checks. Why the red dot?",
        "A reviewer requested changes. Open the thread about the merchant cap.",
      ],
      mechanics: [
        "A reply and a resolution are separate.",
        "Reply keeps the thread open. Reply & resolve sends your answer and closes the thread.",
      ],
      note: [
        "A passing test didn’t read the contract.",
        "Ask whether the cap belongs to the merchant before changing the fallback.",
      ],
      demo: [
        "Follow the cap thread to a decision.",
        "Read the reviewer’s question, compare Ask with Fix, then inspect the merge step.",
      ],
    },
    {
      topic: "threads",
      statement: [
        "Read the cap thread beside its code.",
        "Check which limit the branch actually returns before replying.",
      ],
      question: ["Does every merchant get the same cap?", "Open #481, read limits.ts, then ask for a second opinion."],
      mechanics: [
        "Attach keeps it in the draft.",
        "Quote the thread into the session and add your own question before sending.",
      ],
      note: ["Resolve the threads. Land your PR.", ""],
      demo: [
        "Try the thread on #481.",
        "Click the counts, inspect limits.ts, then return to the thread for Ask or Fix.",
      ],
    },
  ],
  "tour-ticket-flow": [
    {
      topic: "ticketPatch",
      question: [
        "Did the patch implement the ticket?",
        "Read the cap comparison and ask which currency the amount is in.",
      ],
      mechanics: [
        "The ticket and its patch share a session.",
        "The agent reads the tracker through its connected tools. Loom shows the worktree, diff and PR.",
      ],
      note: [
        "The debug print can stay out of this commit.",
        "Stage the refund fix and leave the unrelated hunk behind.",
      ],
      demo: [
        "Follow the refund from ticket to PR.",
        "Trace the worktree, the selected lines and the commit before the agent opens a draft PR.",
      ],
    },
    {
      topic: "lines",
      statement: [
        "Check the line that implements the ticket.",
        "Ask the agent about the comparison before accepting the patch.",
      ],
      question: ["Which return did you mean?", "Select its line number. The path and code travel with the question."],
      mechanics: [
        "Explain goes to the session.",
        "The selected lines are the context. Reading the answer doesn’t post a PR comment.",
      ],
      note: ["A line number beats ‘that bit’.", "Read the agent’s explanation next to the code it’s explaining."],
      demo: ["Try a question on the diff.", "Open the live diff and select a gutter number. Choose Explain."],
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
      note: ["Leave the mouse where it is.", ""],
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
  ],
}

const publishedEditorialChoices = {
  sidebar: { topic: "pins", copy: "demo", format: "original" },
  settings: { topic: "layout", copy: "mechanics", format: "original" },
  keyboard: { topic: "search", copy: "demo", format: "original" },
  "tour-open": { topic: "branches", copy: "note", format: "original" },
  "tour-flat": { topic: "git", copy: "statement", format: "original" },
  "tour-settings": { topic: "layout", copy: "question", format: "original" },
  "tour-lines": { topic: "lines", copy: "demo", format: "original" },
  "tour-pr-tools": { topic: "threads", copy: "question", format: "original" },
  "tour-author-flow": { topic: "threads", copy: "note", format: "original" },
  "tour-keys": { topic: "search", copy: "note", format: "original" },
}

function editorialDraft(id, { topic, copy, format }) {
  const angle = editorialBlocks[id].find((item) => item.topic === topic)
  return { ...editorialTopics[topic], copy: angle[copy] || null, format }
}
