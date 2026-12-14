# Phase 3, increment 2 — admin management: raw runs

Every log here is the whole stdout+stderr of one command, with `TEST_VERBOSE=1`, so
it carries one `ok <n> <message>` line per check. `index.json` holds the commit, the
branch, the counts and the sha256 of each log.

Reproduce from the repo root:

    for s in admin-manage-qa admin-ui-qa commerce-api-qa commerce-e2e-qa \
             commerce-entry-qa admin-summary-qa static-mode-qa; do
      TEST_VERBOSE=1 node qa/$s.mjs
    done

`admin-ui-qa` drives a real headless Chrome at 390px: it opens the panel with the
passphrase, flips a product off, checks that `POST /api/orders` then answers 409 for
that product, flips it back, searches for a buyer, starts the CSV download and reads
the console. `admin-manage-qa` covers the three endpoints directly against the same
dev server.

What is not covered here: a real Cloudflare run. These suites exercise the functions
through `qa/commerce-dev-server.mjs`, which loads the same handler files. The
difference on a real deploy is the KV and R2 bindings, and that has not been run yet.

**Superseded:** this folder was recorded before `delivery/phase2-hardening-20261214`
was merged into the phase-3 branch. The numbers in `index.json` here are the state
at `9237080`. The current state is in `test-evidence/phase3-hardening-merge-20261214/`.
