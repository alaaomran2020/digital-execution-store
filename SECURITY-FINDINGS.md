# Security findings

| # | finding | status |
| --- | --- | --- |
| 1 | the seller gate reads a client address header for its per-client counter | **open, accepted**, documented below with its remediation |
| 2 | order creation accepted any content type from any origin | **closed** (1e3a67a, `qa/abuse-guards-qa.mjs`) |
| 3 | every failed admin attempt wrote two KV keys: ~11,520 writes a day against a 1,000 allowance | **closed** (measured at 360/day, `qa/gate-writes-qa.mjs`) |
| 4 | a customer cookie could reach an admin route | **never existed**; now proved refused on seven routes (`qa/roles-and-sessions-qa.mjs`) |
| 5 | a session could outlive logout, expiry or a password reset | **never existed**; now proved dead in all three cases (`qa/roles-and-sessions-qa.mjs`) |
| 6 | a backup had never been restored | **closed** (`qa/backup-restore-qa.mjs`: 12 records, damaged store, every value back) |


## Finding 1 (open, accepted): the seller gate reads a client address header

**Where:** `functions/api/_lib.js`, `adminClient()`:

    const adminClient = (request) => String(request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim() || 'unknown';

**What it means:** the per-client counter (`ADMIN_LIMIT_CLIENT = 10` wrong passphrases
per fifteen minutes) is keyed on that value. On Cloudflare, `cf-connecting-ip` is set
by the platform and a client cannot forge it, so the header is trustworthy there. On a
host that does not set it, the code falls back to `x-forwarded-for`, which any caller
can set — so on such a host the per-client bucket can be rotated away.

**Why the protection does not depend on it:** the gate has three layers, and only the
first is address-based.

1. **The passphrase itself**, compared in constant time and required on every request
   (`sellerGate`, `functions/api/_lib.js`): same length, no early exit on the first
   byte. No address buys a guess here; every guess costs a full comparison and a 401.
2. **The account-wide counter**, keyed on the constant `'all'`, not on any client value:

       const buckets = [`client:${adminClient(request)}`, 'all'];
       const [perClient, account] = await Promise.all(buckets.map((bucket) => readAttempts(env, bucket)));
       if (perClient >= ADMIN_LIMIT_CLIENT || account >= ADMIN_LIMIT_ALL) {
         return {ok: false, status: 429, message: 'محاولات كتير على لوحة التحكم. جرّب بعد ربع ساعة'};
       }

   `ADMIN_LIMIT_ALL = 60` wrong passphrases in fifteen minutes closes the door for
   everyone, whatever address they present. Rotating a header cannot get past it, and
   `qa/abuse-guards-qa.mjs` asserts exactly that: 65 attempts with a different
   `x-forwarded-for` each time, and the door closes at 60 and stays closed.
3. **The counter is read before the comparison** and a counter that cannot be read or
   written never locks the seller out (the `try`/`catch` around the bucket reads, and
   `noteAttempt(...).catch(() => {})`), so a broken KV degrades to "passphrase only"
   rather than to "nobody gets in".

**Why the naive fix was refused:** replacing the fallback with `'unknown'` would put
every caller in one bucket. Ten wrong guesses from anywhere would then lock the seller
out of his own panel for fifteen minutes — turning a bypass into a denial of service
against the owner. That trade is worse than the finding.

**Rate limits that do not depend on an address at all:**

| limit | where | keyed on |
| --- | --- | --- |
| 5 sign-ups per 15 min | `functions/api/auth/register.js:17` | the email address being registered |
| 8 logins per 15 min | `functions/api/auth/login.js:14` | the email address being signed in |
| 3 reset requests per hour | `functions/api/auth/reset-request.js:17` | the email address asked about |
| 60 admin guesses per 15 min | `functions/api/_lib.js` (`ADMIN_LIMIT_ALL`) | the store, not the caller |
| 25 MiB per package, 80 MB on R2 | `functions/api/admin/upload.js` | the request body |
| JSON only, same origin | `functions/api/orders.js` | the request itself |

**Status:** open, accepted, documented. It closes completely if the deployment is on
Cloudflare (the intended host) or if the app is put behind a proxy that sets
`cf-connecting-ip` and strips `x-forwarded-for`. If the store is ever hosted elsewhere,
the fallback should be deleted and the account-wide counter lowered to compensate —
with the lockout trade-off decided by the owner, not silently.

## Finding 2 (fixed): order creation accepted any content type from any origin

**Where:** `functions/api/orders.js`.

**What it was:** `POST /api/orders` parsed the body whatever the content type and
whoever sent it. A page on another site could create orders with a `text/plain` body —
a request a browser sends without a preflight — spending KV writes and filling the
seller's panel with junk.

**Fix:** `sameOrigin(request)` → 403, and `requireJson(request)` → 415, before the body
is read. The site's own cart posts JSON and is unaffected (`commerce-browser-qa`, 35
checks). Proved by `qa/abuse-guards-qa.mjs` (8 checks).

## Finding 3 (closed): the failed-attempt counter cost more writes than the store could afford

**Where:** `functions/api/_lib.js`, the seller gate.

**What it was:** every wrong passphrase wrote two keys — one per client, one
account-wide. With the documented limits (ten wrong guesses per client per fifteen
minutes, sixty account-wide) that is 11,520 writes a day in the worst case, against a
free-plan allowance of 1,000 writes a day. Worse, the account-wide counter could never
reach sixty: the per-client block throttled a guesser to ten tries per quarter hour, so
the fifteen-minute window reset before the account total ever climbed. The growing lock
never fired, and the attacker got a steady ten writes per quarter hour all day — 950
measured.

**What changed:**

- One record, one key (`rladm`), at most **one write per failed attempt**. A correct
  passphrase writes nothing.
- The account counter runs over **a day**, not fifteen minutes, so sixty guesses are
  reachable and the lock fires.
- The write that locks the gate also carries the block. While the block stands, an
  attempt costs a read and no write.
- Each re-earned lock is longer: 15 min, 30, an hour, two, four, a day.
- The per-client counts live inside the same record (bounded to 20 clients), so a
  client limit costs no second key.

**Measured after the change** — and this is a simulation, not a reading from a
deployment: `qa/gate-writes-qa.mjs` puts a fake clock in front of the real handlers and
runs 43,200 attempts across 24 hours, one every two seconds. The write counts are exact
for the code path; the day is simulated, because time is advanced by the test rather
than waited out.

| | before | after |
| --- | --- | --- |
| KV writes for a day of guessing | 11,520 (worst case), 950 in the same simulation | **360 in the same simulation** |
| writes while the gate is locked | one per attempt | **zero** |
| writes for a correct passphrase | two (the old code noted on success paths too) | **zero** |
| seller back in after a block | n/a | yes, when the block expires, with no manual reset |

360 is 36% of the free allowance and leaves room for real traffic. It is a simulated
day, reproduced by the suite, which fails if a change pushes it past 500. A real
deployment's number would come from Cloudflare's own KV metrics.

## Finding 1 (open): remediation plan

The finding stands and the trade-off is the owner's, so it is not being closed
silently. The plan, in the order it would be done:

1. **On Cloudflare (the intended host) it does not apply.** `cf-connecting-ip` is set
   by the platform and cannot be forged, and the code reads it first. Nothing to do.
2. **If the store is ever hosted elsewhere**, delete the `x-forwarded-for` fallback so
   the per-client bucket keys on `'unknown'`, and lower `ADMIN_LIMIT_ALL` to compensate
   (the account-wide counter is what actually holds). That trade-off — a shared bucket
   lets ten wrong guesses lock the seller out — must be decided by the owner, not by a
   silent code change, which is why it is not done here.
3. **Either way**, the counter is not the protection. The passphrase comparison is, and
   it runs on every request in constant time regardless of any header.

Status: open, accepted, plan above. `qa/abuse-guards-qa.mjs` checks 6-8 hold the
account-wide counter to its promise with a rotating address header.
