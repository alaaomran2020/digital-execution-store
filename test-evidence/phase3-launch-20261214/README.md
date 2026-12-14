# Launch readiness — raw runs

`qa/launch-readiness-qa.mjs` walks the twenty acceptance items from
`.github/internal/kv-only-migration-plan-20261214.md` (branch
`delivery/docs-cloudflare-assessment-20261214`) and marks each PASS, FAIL or NEEDS
PREVIEW. It also runs the nine suites the checklist names and compares their counts.

    TEST_VERBOSE=1 node qa/launch-readiness-qa.mjs
    TEST_VERBOSE=1 node qa/kv-files-qa.mjs

Result of the run recorded here: **18 of 20 items proved locally, 0 failing, 2 marked
NEEDS PREVIEW** (item 14, the preview URL behind Access, and item 20, the cold read of
a package). Both need the Cloudflare project to exist.

The code change this increment needed is item 11: a deployment with no R2 binding now
stores and serves packages from KV, with a `files:index:<key>` size record and a 25 MiB
cap that answers 413 instead of failing at the write. `kv-files-qa.log` is that path
proved end to end with `FILES` deliberately absent (23 checks).

The other logs are the suites the checklist names, run here so the counts in the
report are this run's and not a memory of an earlier one.
