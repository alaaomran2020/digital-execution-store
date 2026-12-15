# Security findings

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
