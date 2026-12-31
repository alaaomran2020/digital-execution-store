# Live Worker — hardened build deployed 2026-12-31

Source of the `digital-execution-platform` Worker after the security/a11y pass below.
It is the live snapshot in `../live-worker-20261231/` plus the hardening from commit
`6f43fc4` ("ECC quality and Hallmark principles"), ported onto the live implementation.

Deployed version: `b9d9389c-9df9-4b34-9bbb-957556901033` (100% traffic), 2026-12-31T02:02:52Z.
Previous version (rollback target): `eb7199da-5482-4570-9031-5afa29b929ae` (deployment `92f74f15-248e-4a9f-845c-3f0ed633ebe8`, 2026-12-30T13:25:35Z).
Bindings unchanged: `ALLOW_SANDBOX_PAYMENT=false`, `PLATFORM` → `PlatformDO` namespace `6313937cf3b5408eab58ee96313b6e1a`.

## What changed (worker.js)

- JSON responses carry `x-frame-options: DENY`, `permissions-policy`, `referrer-policy: no-referrer`
  and `cache-control: no-store` (the catalogue keeps its own `public, max-age=60`).
- Per-IP, per-path rate limiting inside the Durable Object: 12 requests/minute on `/api/login`
  and `/api/register`, 120/minute elsewhere; over the limit answers `429 rate_limited`.
- Request body guard: 64 KB cap (`413 payload_too_large`), JSON parse failures `400 invalid_json`.
- Read routes are GET-only (`/api/catalog`, `/api/product/*`, `/api/me`, `/api/download/*`,
  `/api/resource/*`, `/api/health`, `/sitemap.xml`, `/robots.txt`); a download id must match
  `^[a-z0-9-]+$`.
- Unexpected errors no longer echo internal messages; only a known prefix list passes through,
  everything else is `request_failed`.
- HTML response adds `x-frame-options`, `referrer-policy` and `permissions-policy`.

## What changed (ui.js) — accessibility only

- Skip link ("تخطَّ إلى المنتجات") shown on keyboard focus, with its CSS.
- `role="status" aria-live="polite"` on the toast and on the result count.
- `aria-pressed` on the all/paid/free filter chips, kept in sync in `setType()` and `load()`.
- `aria-label` on the search box, category select, coupon field, email and password fields,
  and on the cart dialog.

No colour, layout, copy or content change: the Graphite & Cobalt palette (`--navy:#171b22`,
`--primary:#1859f8`) is untouched.
