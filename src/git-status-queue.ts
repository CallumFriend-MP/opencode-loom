const CONCURRENT_CHECKS = 4

type Complete<Result> = (result?: Result) => void
type Check<Result> = {
  directory: string
  key: string
  priority: number
  run(signal: AbortSignal): Promise<Result | undefined>
  controller: AbortController
  listeners: Set<Complete<Result>>
}

export function createGitStatusQueue<Result>() {
  const pending = new Map<string, Check<Result>>()
  const running = new Map<string, Check<Result>>()

  const drain = () => {
    while (running.size < CONCURRENT_CHECKS) {
      let next: Check<Result> | undefined
      for (const check of pending.values()) {
        if (!running.has(check.directory) && (!next || check.priority > next.priority)) next = check
      }
      if (!next) return
      const check = next
      pending.delete(check.key)
      running.set(check.directory, check)
      const done: Complete<Result> = (result) => {
        running.delete(check.directory)
        for (const listener of check.listeners) listener(result)
        drain()
      }
      void check.run(check.controller.signal).then(done, () => done())
    }
  }

  return (
    directory: string,
    key: string,
    priority: number,
    fresh: boolean,
    signal: AbortSignal,
    run: Check<Result>["run"],
  ): Promise<Result | undefined> => {
    if (signal.aborted) return Promise.resolve(undefined)
    const current = running.get(directory)
    // A check already running may have read Git before an edit or action finished.
    const reusable = !fresh && current?.key === key && !current.controller.signal.aborted ? current : undefined
    const check = pending.get(key) ??
      reusable ?? {
        directory,
        key,
        priority,
        run,
        controller: new AbortController(),
        listeners: new Set(),
      }
    if (check !== reusable) pending.set(key, check)
    check.priority = Math.max(check.priority, priority)
    // Relay the signal so a large batch doesn't add a listener per folder to the same signal.
    const request = AbortSignal.any([signal])
    return new Promise((resolve) => {
      const complete: Complete<Result> = (result) => {
        request.removeEventListener("abort", cancel)
        check.listeners.delete(complete)
        resolve(result)
      }
      const cancel = () => {
        complete()
        if (check.listeners.size > 0) return
        if (pending.get(key) === check) pending.delete(key)
        else check.controller.abort()
      }
      check.listeners.add(complete)
      request.addEventListener("abort", cancel, { once: true })
      drain()
    })
  }
}
