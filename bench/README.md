# Changes panel benchmarks

Tools for profiling the Changes panel against very large working-copy changes.

Build a synthetic repository, for example 6,000 changed files with about +20k −63k lines:

```sh
bun bench/make-repo.ts /tmp/big-repo
bun bench/make-repo.ts /tmp/huge-repo --files 30000 --deleted 5000 --modified 12000 --added 6000 --lines 20
bun bench/make-repo.ts /tmp/deep-repo --files 40 --deleted 2 --modified 36 --added 2 --lines 2400 --churn 6
```

Time the git side (`listChanges`, `fileDiff`):

```sh
bun bench/server.ts /tmp/big-repo
```

Serve the real panel with a stand-in host, backed by the repository through the plugin's own git code:

```sh
BENCH_REPO=/tmp/big-repo bunx vite --config bench/panel/vite.config.ts
```

Open `http://localhost:5199/` (add `?layout=split`, `?tree=0` or `?mode=unstaged`), then run `await bench.suite()` in the console. It reports long tasks, DOM size, heap, and per-step work while scrolling, jumping, revealing a file, searching, switching layout and refreshing. Keep the tab visible: hidden or throttled tabs delay frames and inflate the scroll numbers.
