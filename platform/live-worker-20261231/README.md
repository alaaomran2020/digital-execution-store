# Live Worker snapshot — 2026-12-31

Byte-exact copy of the Cloudflare Worker that serves the production storefront
(`digital-execution-platform`, routes `digital-execution.cc/*` and `www.digital-execution.cc/*`).

- Source: Cloudflare API `GET /accounts/<acct>/workers/scripts/digital-execution-platform`
  (returns the deployed modules as multipart), fetched 2026-12-31 01:58 UTC.
- Deployed version: `eb7199da-5482-4570-9031-5afa29b929ae` (100% traffic),
  deployment `92f74f15-248e-4a9f-845c-3f0ed633ebe8`, created 2026-12-30T13:25:35Z.
- Bindings at snapshot time: `ALLOW_SANDBOX_PAYMENT=false` (plain text),
  `PLATFORM` → Durable Object class `PlatformDO`, namespace `6313937cf3b5408eab58ee96313b6e1a`.
- Compatibility date: `2025-01-01`.

## Why this exists

This build was uploaded to Cloudflare from outside the repository: no commit, branch or tag in
this repo contains it (its `ui.js` carries the Graphite & Cobalt palette, `--navy:#171b22`,
`--primary:#1859f8`, and its `worker.js` builds the catalogue from `/data/products.json` at
request time). Before this snapshot the live site's source existed only inside Cloudflare.

## What is NOT identical

Content is the deployed module text verbatim. The API delivers modules with multipart framing;
the files here are the module bodies with the framing and the trailing CRLF removed.

## Restoring this build

Upload these three modules as the script's modules (`worker.js` as the main module, importing
`./core.js` and `./ui.js`) with the bindings listed above, then point 100% of the deployment at
the new version. Do not add a Durable Object migration: the `PlatformDO` namespace already exists
and must be reused, or the catalogue, orders and accounts stored in it are lost.
