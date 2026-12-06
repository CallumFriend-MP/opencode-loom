function diffReadingCases(escape) {
  function hunk(first, source, explanation) {
    let oldLine = first,
      newLine = first
    const lines = source.split("\n").map((text) => {
      if (text.startsWith("-")) return { k: "d", n: oldLine++, code: escape(text.slice(1)) }
      if (text.startsWith("+")) return { k: "a", n: newLine++, code: escape(text.slice(1)) }
      oldLine++
      return { k: " ", n: newLine++, code: escape(text) }
    })
    return { lines, explanation }
  }

  function commitCase(file, id, subject) {
    return {
      view: "commits",
      files: [],
      history: [{ dir: "src/refunds/", ft: "TS", st: "M", commits: [id], ...file }],
      commitList: [{ id, subj: subject }],
    }
  }

  const amount = {
    blendPair: true,
    explanation: "Refunds are limited to the amount captured, even when the authorization was larger.",
    lines: [
      { k: " ", n: 8, code: "  return Math.min(" },
      { k: "d", n: 9, code: `    charge.<mark class="wd-d">authorizedAmount</mark>,` },
      {
        k: "a",
        n: 9,
        code: `    charge.<mark class="wd-a">capturedAmount</mark>,`,
        blendedCode: `    charge.<mark class="wd-d wd-strike">authorizedAmount</mark><mark class="wd-a">capturedAmount</mark>,`,
      },
      { k: " ", n: 10, code: "    request.amount," },
      { k: " ", n: 11, code: "  )" },
      { k: " ", n: 12, code: "}" },
    ],
  }
  const words = commitCase(
    {
      name: "amount.ts",
      segs: [
        hunk(
          1,
          `export function refundableAmount(charge, request) {
-    if (!charge.captured) {
-        return 0
-    }
+  if (!charge.captured) {
+    return 0
+  }`,
          "Only indentation changed in the early return.",
        ),
        {
          gap: 3,
          extra: [
            { k: " ", n: 5, code: "" },
            { k: " ", n: 6, code: "  // A refund cannot exceed the payment or the request." },
            { k: " ", n: 7, code: "" },
          ],
        },
        amount,
      ],
    },
    "ab7e219",
    "Limit refunds to the captured amount",
  )

  const ledger = commitCase(
    {
      name: "ledger.ts",
      enclosing: { parent: "RefundLedger", method: "settle(entry)", line: 4 },
      segs: [
        hunk(
          1,
          `export class RefundLedger {
  constructor(private store: LedgerStore) {}

  settle(entry) {
    const charge = this.store.charge(entry.chargeId)
    if (!charge) throw new Error("Missing charge")

    const refunds = this.store.refunds(charge.id)
    const posted = refunds.filter(refund => refund.posted)
    const refunded = posted.reduce((sum, refund) => sum + refund.amount, 0)
    const available = charge.capturedAmount - refunded

    const pending = this.store.pendingRefunds(charge.id)
    const reserved = pending.reduce((sum, hold) => sum + hold.amount, 0)
    const remaining = Math.max(0, available - reserved)

    this.store.recordSettlement({
      entryId: entry.id,
      chargeId: charge.id,
      captured: charge.capturedAmount,
      refunded,
      reserved,
      remaining,
    })

-    return available
+    return remaining
  }
}`,
          "Settlement now returns the amount left after pending refunds have been reserved.",
        ),
      ],
    },
    "a2f06d1",
    "Subtract pending refunds when settling an entry",
  )

  const retry = commitCase(
    {
      name: "retry.ts",
      segs: [
        hunk(
          1,
          `import { refundQueue } from "./queue"
import { gateway } from "./gateway"
import { recordFailure, recordSuccess } from "./ledger"

-const MAX_ATTEMPTS = 2
+const MAX_ATTEMPTS = 3
const BASE_DELAY_MS = 500
const MAX_DELAY_MS = 30_000

function retryDelay(attempt: number) {
  const backoff = BASE_DELAY_MS * 2 ** attempt
  return Math.min(backoff, MAX_DELAY_MS)
}
`,
          "A refund can now be attempted three times.",
        ),
        hunk(
          15,
          `async function scheduleRetry(job, error) {
  const delay = retryDelay(job.attempt)
  const next = {
    refundId: job.refundId,
    key: job.key,
    attempt: job.attempt + 1,
    lastError: error.message,
  }

  await refundQueue.schedule(next, {
-    delay: BASE_DELAY_MS,
+    delay,
    deduplicateBy: next.key,
  })
}
`,
          "The retry uses exponential backoff instead of a fixed delay.",
        ),
        hunk(
          31,
          `export async function runRefund(job) {
  const refund = await gateway.lookup(job.refundId)
  if (refund.status === "complete") return

  try {
    const receipt = await gateway.refund(refund, {
      idempotencyKey: job.key,
    })
    await recordSuccess(refund.id, receipt)
  } catch (error) {
    if (!gateway.isTransient(error)) throw error

    if (job.attempt >= MAX_ATTEMPTS) {
+      await recordFailure(refund.id, error)
      return
    }

    await scheduleRetry(job, error)
  }
}`,
          "The final failed attempt is recorded before the worker stops retrying.",
        ),
      ],
    },
    "cc910e4",
    "Back off and record exhausted refund retries",
  )

  return { "diff-words": words, "diff-scope": ledger, "diff-minimap": { ...retry, showAll: true } }
}

function imageDiffCase() {
  const svg = (body) =>
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${body}</svg>`,
    )}`
  const icon = (fill, badge) =>
    svg(
      `<rect width="256" height="256" rx="56" fill="${fill}"/><circle cx="128" cy="128" r="64" fill="#fff" fill-opacity="0.92"/><path d="M100 128l20 20 40-46" stroke="${fill}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" fill="none"/>${badge ? `<circle cx="200" cy="56" r="28" fill="#f85149" stroke="#fff" stroke-width="6"/>` : ""}`,
    )

  return {
    view: "unstaged",
    draftMessage: "Add a notification badge to the app icon",
    files: [
      {
        dir: "assets/",
        name: "icon.png",
        ft: "IM",
        st: "M",
        add: 0,
        del: 0,
        stage: "none",
        commits: [],
        segs: [],
        image: {
          before: { src: icon("#3b6fd1", false), w: 256, h: 256, size: "2.1 KB" },
          after: { src: icon("#2f5fc4", true), w: 256, h: 256, size: "2.3 KB" },
        },
      },
      {
        dir: "assets/",
        name: "intro.mp4",
        ft: "IM",
        st: "M",
        add: 0,
        del: 0,
        stage: "none",
        commits: [],
        segs: [],
        binaryLabel: "Binary file · 2.1 MB → 2.4 MB",
        lfs: true,
      },
    ],
  }
}
