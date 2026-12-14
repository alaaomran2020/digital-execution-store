# Security gaps found after the hardening merge — raw runs

The gap this increment fixed: `POST /api/orders` had no origin check and no JSON
requirement. A page on another site could create orders with a `text/plain` body —
which needs no preflight — spending KV writes and filling the panel with junk. The
route now answers 415 to a non-JSON body and 403 to another origin.

The limitation this increment pinned down instead of changing: the seller gate's
per-client counter reads `cf-connecting-ip`, and falls back to `x-forwarded-for`,
which a caller can set. On Cloudflare the first header is always set by the platform,
so the fallback never applies; anywhere else it does, and a caller can rotate it. The
account-wide counter (sixty wrong passphrases) still closes the door, and
`abuse-guards-qa` asserts exactly that rather than assuming it. Changing the fallback
to "no address means one shared bucket" would let ten wrong guesses lock the seller
out of his own panel, which is worse than the bypass it closes.

    TEST_VERBOSE=1 node qa/abuse-guards-qa.mjs
