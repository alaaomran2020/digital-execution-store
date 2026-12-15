# CI jobs for the store's server side

The real file is **`qa/ci/backend-and-browser-qa.yml`**: a complete, validated
workflow (name, triggers, two jobs) that can be copied to
`.github/workflows/backend-and-browser-qa.yml` without editing anything.

Why it is not already in `.github/workflows/`: the GitHub token Instinct pushes with
has Contents write and no `workflow` scope, and GitHub refuses any push that adds or
changes a file under `.github/workflows/` without it. The owner can add it from the
GitHub web editor or the GitHub app, or issue a token with workflow scope.

What it adds: `backend-qa` runs the handler suites Cloudflare actually executes
(host gate, measurement ceiling, closed accounts, routing manifest, orders, payment,
delivery, authorisation, gate counters, limits, integrity, counters, panel, headers,
analytics, launch checklist, package files, gate writes). `browser-qa` runs the five
suites that drive a real Chrome at phone width. Every command in it was run locally
against this branch and passed; the only untested part is the runner itself.
