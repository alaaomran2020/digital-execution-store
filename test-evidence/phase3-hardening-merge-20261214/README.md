# The hardening merge — raw runs

Recorded after `delivery/phase2-hardening-20261214` was merged into
`delivery/phase3-admin-20261214` (merge base `236c8d0`, hardening commits `b6117ed`,
`e6642f7`, `218f892`). Everything here is the whole stdout+stderr of one command with
`TEST_VERBOSE=1`, so each log carries one `ok <n> <message>` line per check.
`index.json` holds the commit, the counts, each log's sha256 and the probe numbers.

Reproduce:

    for s in security-regression-qa download-counter-qa admin-gate-qa \
             api-headers-qa register-limit-qa admin-manage-qa admin-ui-qa \
             admin-summary-qa static-mode-qa commerce-api-qa commerce-e2e-qa \
             commerce-entry-qa accounts-api-qa accounts-browser-qa \
             commerce-browser-qa commerce-qa; do
      TEST_VERBOSE=1 node qa/$s.mjs
    done
    node qa/security-gap-probe.mjs

`probe.log` is a measurement, not a pass: it prints the headers on all 24 API
route+method pairs, the status codes on all 14 admin route+method pairs, and what a
buyer receives when the counter write throws. Its numbers are in `index.json` under
`probe`.

What the probe shows after the merge, against what it showed before:

| measured | before the merge | after |
| --- | --- | --- |
| routes with the four security headers | 0 of 24 | 24 of 24 |
| admin route pairs that answer 429 after ten wrong passphrases | 0 of 14 | 14 of 14 |
| `register` rate limit reachable | no | yes (429 after five attempts) |
| paid download when the counter write throws | 500, no file | 200, exact bytes, no counter written |

Still not covered: a real Cloudflare run. These suites load the same handler files
through `qa/commerce-dev-server.mjs`, which now also runs the real `_middleware.js`
and passes a `waitUntil`, so the local path matches a deploy's shape but not its KV
and R2 bindings.
