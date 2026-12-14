# ADR: accounts decide the plan, so the zero-cost path has no accounts

Date: 2026-12-14
Status: accepted, no code change

## The decision

The zero-cost deployment path is the one **without customer accounts**: a buyer gets
an order number and a download token, and nothing signs in. Accounts stay in the code
and keep working wherever the deployment can afford them, but they are not part of
the no-spend route.

## Why, with the number that decides it

Measured on 2026-12-14 with `qa/perf-bench.mjs`, 100 requests per route, dev server
running the same handler files a deploy runs:

- `POST /api/auth/register`: **40.0 ms CPU per request**
- `POST /api/auth/login`: **39.9 ms CPU per request**

Both are PBKDF2-SHA256 at 210,000 iterations. Cloudflare's documented limit is **10 ms
of CPU per request on Workers Free**, and a request that exceeds it fails with
`Error 1102 — Worker exceeded resource limits`. Workers Paid raises that to 5 minutes
(default 30 seconds) for $5/month.

So on the free plan, signing up and signing in would fail, not slow down. The cost of
the password hash is the right cost — 210,000 iterations is a security floor, not
slack — so the choice is between paying $5 a month and not offering accounts.

## What follows

- Guest ordering with a reference and a signed download token is the path that must be
  perfect, because it is the path that works for free. It already exists and is
  covered: order creation, confirmation, download, expiry, revocation.
- Accounts are an upgrade the owner turns on when he decides to pay for the plan, not
  a dependency of selling a file.
- Nothing in the code changes because of this record. `/api/auth/*` stays as it is,
  and the panel keeps working on any plan that runs Functions at all.
- If the plan is bought, this ADR is superseded and the only thing to revisit is the
  recommendation in the launch checklist, not the implementation.

## What this does not decide

Whether to buy the paid plan. That is the owner's money decision, and the measurement
above is the input to it: $5/month is what makes accounts possible, and the store
works without them at zero cost.
