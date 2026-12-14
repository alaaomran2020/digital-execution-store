# Closing the security items — raw runs

Six items, each with its own suite. Every log is the whole stdout+stderr of one command
with `TEST_VERBOSE=1`, so it carries one `ok` line per check.

| item | suite | checks | what it proves |
| --- | --- | --- | --- |
| 1. KV writes from failed attempts | `gate-writes-qa` | 12 | a simulated day of guessing (43,200 attempts) costs **360** KV writes, down from 11,520 worst case / 950 measured; a correct passphrase writes nothing; nothing is written while the gate is locked; the seller is back in when the block expires |
| 2. roles | `roles-and-sessions-qa` | 46 (roles half) | a buyer cookie is refused on seven admin routes and cannot confirm a payment; one buyer cannot read another's order; the customer list carries no hash, salt, algorithm or iteration count |
| 3. sessions | `roles-and-sessions-qa` | 46 (session half) | cookie flags, a tampered or empty session refused, logout kills the cookie immediately, an expired record is refused, a password reset kills the sessions that were open |
| 4. limits and lockouts | `roles-and-sessions-qa`, `register-limit-qa`, `admin-gate-qa` | 46 + 10 + 24 | login refuses the ninth attempt and releases after the window, reset refuses the fourth, sign-up refuses the sixth, and each one lets the legitimate user back in with the right password |
| 5. backup and restore | `backup-restore-qa` | 17 | 12 records backed up, the store damaged (two orders deleted, one account corrupted, every session gone), restored, and every value, the panel counts, the session and the package bytes came back identical |
| 6. findings | `SECURITY-FINDINGS.md` | — | every finding closed or documented with a plan; the IP finding stays open on purpose with its remediation |

Reproduce:

    for s in gate-writes-qa roles-and-sessions-qa backup-restore-qa admin-gate-qa \
             abuse-guards-qa security-regression-qa launch-readiness-qa; do
      TEST_VERBOSE=1 node qa/$s.mjs
    done

`gate-writes-qa` and `roles-and-sessions-qa` put a fake clock in front of the real
handlers, so the windows and expiries are exercised in seconds instead of hours.
`backup-restore-qa` runs entirely on an in-memory store; no real data was touched.
