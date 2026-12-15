# Round 2: browser suites, full commerce lifecycle, rollback rehearsal

All of it on `delivery/publish-candidate-20261214`. `main` was not touched and nothing was deployed.

## 1. Browser suites after installing Playwright

    npm i playwright --no-audit --no-fund          # 1.66.0, package only
    export CHROMIUM_PATH=/usr/bin/google-chrome    # the suites honour it instead of a downloaded chromium

| suite | result | log |
| --- | --- | --- |
| `chrome-v121-local-check` | PASS, 2 records, xlsx 5359 B, pdf 61739 B, json 813 B | `browser-qa-chrome-v121.log` |
| `design-studio-browser-qa` | PASS at 320/390/768/1440 (29+29+27+27 = 112 assertions), 0 page errors | `browser-qa-design-studio.log` |
| `premium-site-browser-qa` | PASS, 45/16/16/45 routes across four widths, 536 assertions | `browser-qa-premium-site.log` |

The two site suites need a static server at 4173: `node qa/commerce-dev-server.mjs --port 4173`.

Re-run of the three suites that already passed, now with Playwright present and the same
`CHROMIUM_PATH`, to show they do not depend on the environment: `commerce-browser-qa` 35,
`accounts-browser-qa` 22, `admin-ui-qa` 15, identical counts (`browser-qa-rerun-three.log`).

## 2. Full commerce lifecycle

`qa/lifecycle-e2e-qa.mjs` walks one buyer end to end: register an account, prove the session,
add the product in a real headless Chrome cart, submit checkout, show that an unpaid order has
no download, have the seller confirm payment, upload the package, download the exact bytes,
download five more times, read the counter, then read the order back from the buyer's account.
37 checks, all pass: `lifecycle-e2e.log`.

No money and no payment provider exists in this flow. Payment in this store is Vodafone Cash /
WhatsApp plus the seller confirming in the gate, so "payment" here is the real seller-confirm
handler, not a card charge. That is a simulation of the payment step, stated plainly.

## 3. Rollback rehearsal

`rollback-rehearsal.log`: a separate clone (`/tmp/rb`), merge the candidate into a scratch copy of
main, then `git revert -m 1`. The tree after the revert is `eedcd41a7caad6bf35d37d23353b7eb28d768299`,
byte-identical to main's tree at `a072ca6`, zero files differ, clean worktree. `store-qa` fails again
on the same ten products afterwards, which shows the revert removed the real fix rather than
producing an empty commit.
