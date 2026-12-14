# Security probe — measured state, 2026-12-14

This is not a test suite. `qa/security-gap-probe.mjs` measures three things and prints
them; it asserts nothing and always exits 0. The log here is its raw output.

    node qa/security-gap-probe.mjs

What it measured on branch `delivery/phase3-admin-20261214` (commit 14191b4):

1. **Security headers on /api/*** — 24 route+method pairs (18 paths). Every one sets
   `cache-control: no-store`. None sets `x-content-type-options`, `referrer-policy`,
   `x-frame-options` or `content-security-policy`. So the header fix is not in the code.
2. **Rate limiting on admin routes** — 10 admin paths, 12 unauthenticated requests each:
   no 429 on any of them, every one answers 401 or 405 every time. Login and
   reset-request do throttle (429 after 8 and 3 attempts). Register never reaches its
   own limit in practice: the counter is only incremented after the duplicate-email
   check, so a repeated sign-up with the same address answers 409 and never counts.
3. **Counter write failure** — with a KV whose `put` throws for `stats:` keys, the paid
   buyer's download answers **500 with `{"error":"KV write refused (probe)"}` and no
   file**. The order and the payment confirmation succeed; only the download breaks.
   `functions/api/download.js` awaits `bumpStats()` before it returns the file, so a
   statistics write can take a paid download down with it.

None of the three is fixed on this branch. A fix would be: one shared `apiHeaders()`
spread into every response; a rate limiter on the admin gate keyed by IP plus the
failed-passphrase count; and `bumpStats` made fire-and-forget with its own try/catch
so a counter failure is logged and never blocks the bytes.
