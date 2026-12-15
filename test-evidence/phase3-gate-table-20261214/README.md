# The 43 files in qa/, run one by one

`test-evidence/phase3-gate-table-20261214/all-43.log` is the raw pass: one line per file with `exit|name|last line`.

40 are suites and were run. The other three are helpers that the suites import, not gates.

| # | file | result | reason if it did not pass |
| --- | --- | --- | --- |
| 1 | `qa/abuse-guards-qa.mjs` | pass | — |
| 2 | `qa/accounts-api-qa.mjs` | pass | — |
| 3 | `qa/accounts-browser-qa.mjs` | pass | — |
| 4 | `qa/admin-gate-qa.mjs` | pass | — |
| 5 | `qa/admin-manage-qa.mjs` | pass | — |
| 6 | `qa/admin-summary-qa.mjs` | pass | — |
| 7 | `qa/admin-ui-qa.mjs` | pass | — |
| 8 | `qa/api-headers-qa.mjs` | pass | — |
| 9 | `qa/chrome-v121-local-check.mjs` | FAIL | cannot run here: imports playwright, not installed |
| 10 | `qa/commerce-api-qa.mjs` | pass | — |
| 11 | `qa/commerce-browser-qa.mjs` | pass | — |
| 12 | `qa/commerce-e2e-qa.mjs` | pass | — |
| 13 | `qa/commerce-entry-qa.mjs` | pass | — |
| 14 | `qa/commerce-qa.mjs` | pass | — |
| 15 | `qa/design-studio-browser-qa.mjs` | FAIL | cannot run here: imports playwright, not installed |
| 16 | `qa/design-studio-images-qa.mjs` | pass | — |
| 17 | `qa/design-system-qa.mjs` | pass | — |
| 18 | `qa/download-counter-qa.mjs` | pass | — |
| 19 | `qa/free-history-persistence-qa.mjs` | pass | — |
| 20 | `qa/free-release-qa.mjs` | pass | — |
| 21 | `qa/free-resources-qa.mjs` | pass | — |
| 22 | `qa/internal-docs-guard.mjs` | pass | — |
| 23 | `qa/kv-files-qa.mjs` | pass | — |
| 24 | `qa/launch-readiness-qa.mjs` | pass | — |
| 25 | `qa/m1m2-storefront-qa.mjs` | pass | — |
| 26 | `qa/paused-products-qa.mjs` | pass | — |
| 27 | `qa/perf-bench.mjs` | pass | — |
| 28 | `qa/premium-site-browser-qa.mjs` | FAIL | cannot run here: imports playwright, not installed |
| 29 | `qa/premium-site-qa.mjs` | pass | — |
| 30 | `qa/register-limit-qa.mjs` | pass | — |
| 31 | `qa/security-gap-probe.mjs` | pass | — |
| 32 | `qa/security-regression-qa.mjs` | pass | — |
| 33 | `qa/seo-audit.mjs` | pass | — |
| 34 | `qa/seo-live-smoke.mjs` | FAIL | live-network smoke: the host answered with a Cloudflare challenge |
| 35 | `qa/seo-visibility-qa.mjs` | pass | — |
| 36 | `qa/site-sections-qa.mjs` | pass | — |
| 37 | `qa/static-mode-qa.mjs` | pass | — |
| 38 | `qa/store-qa.mjs` | pass (skip) | — |
| 39 | `qa/storefront-build.mjs` | pass | — |
| 40 | `qa/storefront-paused-qa.mjs` | pass (skip) | — |
| — | `qa/commerce-dev-server.mjs` | helper | the local stand-in for Pages that the suites mount; not a gate |
| — | `qa/storefront-parts.mjs` | helper | shared storefront fragments; not a gate |
| — | `qa/sync-storefront.mjs` | helper | writes the storefront from the registry; not a gate |

Four files exit non-zero and none of them is a failing check: three cannot load `playwright` in this environment, and `seo-live-smoke` is answered by the host's bot protection. Everything that runs, passes.
