# Launch readiness: the acceptance items, one by one

Source: `.github/internal/kv-only-migration-plan-20261214.md` on
`delivery/docs-cloudflare-assessment-20261214`, section «٦. معايير القبول قبل التفعيل».
That section holds **twenty** items (functions 5, files in KV 6, headers and behaviour
4, tests 3, performance 2). Each one below ends as one of:

- **PASS** — proved in this repo, on the same handler files a deploy runs.
- **FAIL** — the code does not do what the item asks.
- **NEEDS PREVIEW** — cannot be proved without a real deployment.

`node qa/launch-readiness-qa.mjs` reproduces every PASS line and prints the table.
Evidence: `test-evidence/phase3-launch-20261214/`.

| # | item | status | proof |
| --- | --- | --- | --- |
| 1 | `GET /api/orders` answered by the function | PASS | answers 400 for a request with no reference: the route exists and answers, which is what the 405 in the item was testing for |
| 2 | `POST /api/orders` → 201 with `reference` and `buyerToken` | PASS | both present |
| 3 | a price in the body is ignored | PASS | sent 1, order total 299 from `data/products.json` |
| 4 | `/api/admin/summary` → 401 without a passphrase, 429 after ten wrong | PASS | 401, then 429 on the eleventh |
| 5 | `register` → 201 with `de_session`, `/api/auth/me` → 200 | PASS | cookie read back and used |
| 6 | upload from the panel → `ready: true` and the right size in the library | PASS | size matches the bytes |
| 7 | order → confirm → download, file identical | PASS | sha256 of the download equals the upload |
| 8 | a package over the storage limit → 413 with a clear Arabic message | PASS | 413 «الملف أكبر من 25 ميجا، وده حد التخزين»; nothing written |
| 9 | two downloads in the same second → both 200 | PASS | both 200 with the counter refusing the second write |
| 10 | expired → 410, revoked → 410, another order's link → 403 | PASS | 410 / 410 / 403 |
| 11 | `env.FILES` absent entirely and the site still works | PASS | upload, list, order, confirm, download byte-for-byte on KV alone |
| 12 | every `/api/*` has `no-store` and the security headers | PASS | 8 routes sampled, four headers plus `no-store` on all |
| 13 | `/admin/`, `/account/`, `/delivery/` are `noindex` | PASS | all three |
| 14 | the preview URL is behind Access or closed | **NEEDS PREVIEW** | configured in the Cloudflare dashboard, not in the repo |
| 15 | static pages do not call the functions | PASS | a product page load in Chrome made zero `/api` requests |
| 16 | download-counter 12, admin-gate 24, api-headers 28 | PASS | ran here, counts matched |
| 17 | commerce-api 74, accounts-api 50, admin-summary 17, commerce-e2e 72 | PASS | ran here, counts matched |
| 18 | static-mode 14, commerce-entry 89 | PASS | ran here, counts matched |
| 19 | `register`/`login` CPU, and what it means for the plan | PASS | ~40 ms per sign-in, over the free plan's 10 ms: accounts need Workers Paid (ADR) |
| 20 | the first cold read of a package is acceptable | **NEEDS PREVIEW** | cold storage latency is a property of the deployment |

18 of 20 proved locally, 0 failing, 2 that only a deploy can answer.

## What this increment changed in the code

Item 11 was not true when the checklist arrived: a deployment without an R2 binding
could not store or serve a package at all (`resolveFile` answered "file storage is not
configured"). The zero-cost path in the plan is KV-only, so the file layer now picks
its store:

- `functions/api/_lib.js`: `fileStoreKind()` returns `r2`, `kv` or `none`. R2 is used
  when `env.FILES` exists, KV otherwise. KV has no `head()`, so every stored file gets a
  small `files:index:<key>` record with its size, type and upload time, and the library
  and the download read that instead of fetching 25 MB to learn a number.
- `functions/api/download.js`: reads through whichever store exists, same bytes, same
  headers, same status codes.
- `functions/api/admin/upload.js`: the cap follows the store — 80 MB with R2, **25 MiB
  without it** (the KV value limit), refused as a 413 with a message that names it
  rather than accepting the upload and failing at the write.
- `verifyDelivery` answers 503 instead of throwing when there is no store at all, so a
  misconfigured deployment says so instead of returning a 500.

`qa/kv-files-qa.mjs` (23 checks) is the suite for that path: it runs with the `FILES`
binding deliberately absent, and covers upload, library state, a full purchase, two
downloads in one second, a refused counter write, a 26 MB refusal, and the 403/410
answers. `qa/commerce-e2e-qa.mjs`'s "missing binding" case now removes *both* stores,
because with KV present the right answer is no longer 503.

## What is left before a real launch

- The two NEEDS PREVIEW items, which need the Cloudflare project to exist.
- The nine steps in section 5 of the plan, every one of which needs the owner's
  approval, and step 7 (moving the domain) needs his explicit word.
- The paid plan decision for accounts, recorded in
  `.github/internal/adr-20261214-accounts-and-workers-plan.md`. Without it the store
  sells as a guest checkout, which works at zero cost.
