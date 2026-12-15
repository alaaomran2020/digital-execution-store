# CI jobs for the store's server side — to be appended to
# .github/workflows/store-qa.yml under the existing `jobs:` key.
#
# Why this file exists instead of the workflow itself: the GitHub token Instinct
# pushes with has Contents write but not `workflow` scope, so a push that changes
# .github/workflows/* is refused by GitHub. The two jobs below were written and run
# locally against the same commands; moving them into the workflow needs a token
# with workflow scope, or one paste in the GitHub editor.
#
# What they cover: backend-qa runs the handler suites Cloudflare executes (host
# gate, measurement ceiling, closed accounts, routing manifest, orders, payment,
# delivery, authorisation, gate counters, limits, integrity, counters, panel,
# headers, analytics, launch checklist). browser-qa runs the five suites that drive
# a real Chrome at phone width. Before this, CI covered only front-end and SEO.

```yaml
  # The store's server side: the handlers Cloudflare runs, the order lifecycle,
  # the seller gate, the measurement ceiling and the admin host gate. None of this
  # needs a browser, so it runs on every pull request in about a minute.
  backend-qa:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: The panel and the admin API answer on the apex only
        run: node qa/admin-host-gate-qa.mjs
      - name: Measurement cannot consume the ordering quota
        run: node qa/track-quota-qa.mjs
      - name: The account surface is closed and says so
        run: node qa/accounts-closed-qa.mjs
      - name: Routing manifest keeps every static asset off the Functions
        run: node qa/routes-manifest-qa.mjs
      - name: Orders, payment, delivery and the seller gate
        run: node qa/commerce-api-qa.mjs
      - name: The whole purchase path over HTTP
        run: node qa/commerce-e2e-qa.mjs
      - name: Order lifecycle from cart to cancelled
        run: node qa/lifecycle-e2e-qa.mjs
      - name: Authorisation on every admin route
        run: node qa/admin-authz-qa.mjs
      - name: The seller gate counts wrong passphrases without locking the seller out
        run: node qa/admin-gate-qa.mjs
      - name: Abuse guards on the order and account routes
        run: node qa/abuse-guards-qa.mjs
      - name: Order limits and duplicate suppression
        run: node qa/order-limits-qa.mjs
      - name: Delivery integrity, the right file for the right order
        run: node qa/delivery-integrity-qa.mjs
      - name: Download counters survive a failing write
        run: node qa/download-counter-qa.mjs
      - name: The panel's summary, products, customers and export
        run: node qa/admin-summary-qa.mjs && node qa/admin-manage-qa.mjs && node qa/admin-xss-qa.mjs
      - name: The panel at the scale of a working store
        run: node qa/admin-scale-qa.mjs
      - name: API security headers on every response shape
        run: node qa/api-headers-qa.mjs
      - name: The KPI sheet and the collector
        run: node qa/analytics-qa.mjs
      - name: The launch checklist
        run: node qa/launch-readiness-qa.mjs

  # The same store driven by a real browser at phone width. Chrome is preinstalled
  # on the runner, which is what these suites spawn.
  browser-qa:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: The panel loads and works under its own CSP
        run: node qa/admin-headers-qa.mjs
      - name: The buyer journey at 390px
        run: node qa/purchase-journey-qa.mjs
      - name: The cart and checkout in a browser
        run: node qa/commerce-browser-qa.mjs
      - name: The account surface is a closed notice
        run: node qa/accounts-browser-qa.mjs
      - name: Every commerce page explains itself without a backend
        run: node qa/static-mode-qa.mjs
```
