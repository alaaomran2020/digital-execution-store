# Commerce (phase 2)

**What is live today: WhatsApp.** A product page shows the price and one action:
«اطلب على واتساب». It opens the owner's own WhatsApp with an Arabic message ready
that names the product, the price and the order intent. He takes the Vodafone Cash
transfer and sends the file on WhatsApp, which is how the business already runs.
No account, no cart, no backend, nothing to configure.

## The one place a real gateway would switch on

`qa/storefront-build.mjs`:

```js
export const orderUrl = (product, price) => `https://wa.me/${WHATSAPP}?text=…`;
```

Every order button on every product page is built from this function. Return a
checkout URL here (Paymob, Fawry, Stripe, a payment link) and the whole catalogue
follows on the next render: no page, no other file changes. `WHATSAPP` right above
it is the number those buttons open today.

## What is in the repo but not on the site

A complete order backend was built and tested in phase 2. It is **parked**: no page
loads it, nothing calls it, and the site works with or without it.

| Piece | Where | State |
| --- | --- | --- |
| Order API: create, buyer read, seller list, confirm payment, issue and revoke delivery links, upload a package, product library | `functions/api/**` | Written and tested, not deployed, not called by any page. |
| Shared client: totals, state machine, payment instruction, WhatsApp helpers | `assets/commerce/commerce.js` | Kept for when a gateway needs it; no page imports it now. |
| Tests for all of it | `qa/commerce-qa.mjs`, `qa/commerce-api-qa.mjs`, `qa/commerce-e2e-qa.mjs`, `qa/commerce-dev-server.mjs` | Passing: 38 + 62 + 55 checks. |

What the backend would need before it could be switched on: a Cloudflare Pages
project with a KV namespace (`ORDERS`), the secrets `SELLER_PASSPHRASE` and
`DOWNLOAD_SECRET`, and an R2 bucket (`FILES`). `DEPLOYMENT.md` has the dashboard
steps.

## Phase 2 pages, restored on a delivery branch

`/cart/`, `/order/`, `/delivery/` and `/admin/` are back in the repo (restored from
`42e28d1` and brought onto the current API). They are deliberately **not part of the
live flow**:

- every page carries `noindex,nofollow` and none of them appears in `sitemap.xml`;
- no published page links to them, so a buyer on the live site never reaches a cart
  that is not switched on;
- `qa/commerce-e2e-qa.mjs` asserts exactly that, and `qa/commerce-browser-qa.mjs`
  drives the whole path in a headless browser at 390px.

The cart accepts `/cart/?add=<slug>&qty=<n>`, so a product page can hand a buyer
straight to a filled cart once the flow is switched on. The product and its price
come from `data/products.json`; a price in the URL is ignored, and a paused product
cannot be added.

## The way in from a product page

`buyActions()` in `qa/storefront-build.mjs` is the only place that decides it:

| Product | `commerceBackend` | What the hero shows |
| --- | --- | --- |
| paid | `true` | «أضف للسلة» (secondary) beside «اطلب على واتساب» (primary) |
| paid | `false` | «اطلب على واتساب» only — exactly what the live site serves today |
| free (price 0) | either | «حمّله مجانًا» to its own route (`access_url`), never the cart |

Switching it on is a deploy decision, not a code change: set the two secrets and
the KV/R2 bindings, set `commerceBackend: true` in `data/storefront-mode.json`, and
re-render. With the flag off the rendered pages are byte-identical to the live site,
which is what `qa/commerce-entry-qa.mjs` asserts in both modes.

Its design, if it is ever turned on:

- Prices come from `data/products.json` on the server; a price sent by a browser is ignored.
- `paid` is reachable only through the seller-gated confirm endpoint.
- A delivery link is HMAC-signed, expiring (72 hours by default), revocable, and bound to one order.
- A product file is uploaded once per product (`products/<slug>/package.zip`) and reused by every order of it; a per-order copy overrides it.
- Nothing in a browser can mint a link or mark an order paid.

## What the site does not do

- No payment is taken or verified on the site. The transfer happens on Vodafone Cash, and he confirms it himself.
- No order records, no accounts, no "my orders" page. A buyer keeps the WhatsApp thread.
- No cart. One product page, one action.
- No analytics on the order action beyond the existing `data-track="product_whatsapp_click"` attribute.

## Tests that cover the live path

`/tmp/wa-check.mjs` drives a headless Chrome over all 9 published products at 1440px
and 390px: the price is on the page, every order button opens `wa.me/201011673107`
with the product name and price in the message, the paused Career Kit is not
offered, no page requests `/api`, no console errors, no horizontal overflow.
`qa/store-qa.mjs` (302 checks in paused mode, full pass in open mode),
`qa/site-sections-qa.mjs`, `qa/design-system-qa.mjs` and `qa/seo-visibility-qa.mjs`
cover the rest of the site.

## Customer accounts (phase 2, on the same delivery branch)

`/account/` and `/reset/` are parked exactly like the cart: `noindex`, out of the
sitemap, and linked from no published page.

- **Passwords** are stored as PBKDF2-SHA256, 210k iterations, per-user salt. The
  plain password is never stored, logged or echoed; `qa/accounts-api-qa.mjs` reads
  the KV record and asserts both facts.
- **Sessions** are random ids in KV, delivered as an `HttpOnly; Secure;
  SameSite=Lax` cookie for 30 days. Logout deletes the record, and a password
  reset deletes every session of that account.
- **«طلباتي»** lists the orders whose checkout email matches the account. An order
  placed before the account existed is attached at login.
- **Reset without an email provider:** the buyer asks from `/account/`, the seller
  issues the link from the admin panel and sends it on WhatsApp. The link is
  single-use, expires in 30 minutes, and only its hash is stored — so it cannot be
  read back, only reissued.
- **Brute force:** 8 failed logins per address per 15 minutes, 3 reset requests per
  hour, 5 sign-ups per address per 15 minutes.
- Sign-up and login answer the same way for an unknown address as for a wrong
  password, so the form cannot be used to discover which accounts exist.

Known limit, stated plainly: there is no email verification, because that needs a
provider the owner has ruled out. An account is therefore only as good as the
address the buyer typed, and the reset path depends on the seller being reachable.

## Two hosts, one set of pages

The same files are served by GitHub Pages (static only) and, when it exists, by
Cloudflare Pages (static + `functions/`). Every commerce page asks
`backendAvailable()` once — it calls `/api/auth/me`, which answers 401 when the
function exists and 404 when the host only serves files — and then either works
or explains itself. `qa/static-mode-qa.mjs` serves the repo with no `/api` at all
and asserts that each page shows the notice, has no raw error text, no overflow
and no console errors.

## Seller numbers

`GET /api/admin/summary` (seller-gated) counts, from the orders on the server:
totals by state, confirmed revenue, pending revenue, buyers, accounts, pending
reset requests, per-product orders/copies/confirmed money/downloads, and the last
30 days of order counts. Confirmed money is only what the seller confirmed;
nothing is seeded and nothing is estimated. The admin panel renders it as cards
plus a stacked per-product list that reads at 390px.

## Managing the store from the panel (phase 3)

Three more seller-gated endpoints, all of them refusing without the passphrase:

- `GET /api/admin/products` — every product in `data/products.json` with its price,
  whether its file is in the FILES bucket (`ready`, size), how many orders and
  confirmed orders it has, confirmed money, and downloads.
- `PUT /api/admin/products` — `{slug, available, note}`. Turning a product off writes
  `productoff:<slug>` to the ORDERS namespace; `POST /api/orders` then refuses that
  slug with 409 and a neutral message («المنتج ده مش متاح للطلب دلوقتي. كلّم المتجر
  على واتساب.»). Turning it back on deletes the key. The static product page is not
  rewritten — it changes on the next build, which is honest about the fact that a
  file host cannot run code.
- `GET /api/admin/customers?q=` — accounts and guest buyers merged on the email,
  with order counts and confirmed money. No password hash, no salt, no session ever
  leaves this endpoint.
- `GET /api/admin/export` — every order as CSV: UTF-8 BOM, CRLF, quoted fields, and a
  leading `'` on any cell that starts with `=`, `+`, `-` or `@` so a buyer's name
  cannot become a formula in the seller's spreadsheet.

The panel now has a customers search, a CSV button and a per-product row with the
file state and a stop/resume switch. `qa/admin-manage-qa.mjs` covers the endpoints
(39 checks) and `qa/admin-ui-qa.mjs` drives the real page in Chrome: it flips a
switch, confirms the server then refuses an order for that product, flips it back,
searches for a buyer, starts the download, and checks the 390px layout and the
console (15 checks).

## The hardening merge (phase 2 branch, now on the phase-3 branch)

`delivery/phase2-hardening-20261214` carried three fixes that were written on a
parallel branch after the phase-3 branch had already forked, so the phase-3 branch
was running without them. They are merged in here:

- **A paid download never dies of its own counter.** `bumpStats` catches a failed
  write per product and returns what failed; `download.js` hands the count to
  `waitUntil` when the runtime offers it. A buyer whose file is ready gets the
  file even when the KV counter cannot be written.
- **A brute-force counter on the seller gate.** `adminGate` keeps the constant-time
  passphrase compare and adds a per-client limit (ten wrong passphrases in fifteen
  minutes) and an account-wide one (sixty). Over the limit the caller is refused
  with 429 before the comparison runs. A counter that cannot be read or written
  never locks the seller out, and an unconfigured passphrase stays a 503.
- **Security headers on every `/api/*` response**, from `json()`/`fail()` and from
  `functions/api/_middleware.js` for the responses a handler builds by hand (the
  file stream, the OPTIONS preflight). Pages does not apply a `_headers` file to
  Functions, which is why this is code and not a config file.

The three admin routes added in phase 3 (`products`, `customers`, `export`) were
written before `adminGate` existed and still called the old synchronous gate; they
now use `adminGate` like every other admin route. The dev server also runs the real
`_middleware.js` and passes a `waitUntil`, so the local suites exercise the same
path a deploy does.

One more fix, found by the probe rather than by a test: `register` incremented its
attempt counter *after* the duplicate-email check, so a repeated sign-up for an
existing address answered 409 and was never counted, and the fifth-attempt limit
could never be reached. The counter is now incremented before that check.

`qa/security-regression-qa.mjs` holds all three together (64 checks), and
`qa/security-gap-probe.mjs` measures the same three without asserting, so a
regression shows up as a changed number as well as a failing suite.

## Where a package lives: R2, or KV when there is no R2

The zero-cost deployment has no R2 bucket, so the file layer picks its store at
runtime: `fileStoreKind(env)` answers `r2` when the `FILES` binding exists, `kv` when
only `ORDERS` does, and `none` when neither is configured (which is a 503, said out
loud, not a 500).

KV has no `head()`, so every stored package also writes a `files:index:<key>` record
with its size, content type and upload time. The library and the panel read that
record; nothing fetches a package to learn how big it is. The upload cap follows the
store too: 80 MB on R2, 25 MiB on KV — the KV value limit — refused as a 413 whose
message names the limit, instead of accepting the upload and failing at the write.

`qa/kv-files-qa.mjs` runs the whole purchase path with `FILES` deliberately absent
(23 checks): upload, library state, order, confirm, download byte-for-byte, two
downloads inside one second, a refused counter write, a 26 MB refusal, and the
403/410 answers on a bad link.
