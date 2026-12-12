# Commerce (phase 2)

The storefront is static. Orders, payment confirmation and file delivery now run
on Cloudflare Pages Functions in this repo (`functions/api/`), so the buyer and the
seller read the same record and the download link is checked on a server, not in
a browser. This document says what runs where, what the tests cover, and what is
still open.

## What exists now

| Piece | Where | What it really does |
| --- | --- | --- |
| Cart | `assets/commerce/commerce.js` + `/cart/` | Lines in `localStorage` (`de:cart:v1`), quantities 1–20, totals from the registry price, survives a refresh, one column on a phone. |
| Checkout | `/cart/` → `POST /api/orders` | Name, phone, email + slugs and quantities. The **server** prices the cart from `data/products.json`; a price sent by the browser is ignored. Returns the reference (`DE-YYMMDD-XXXX`) and a buyer token. |
| Order record | `order:<reference>` in KV | One shared record with a state, a history and the customer details. The buyer reads it back at `/order/?ref=…` with the token kept on that device (`de:tickets:v1`). No card data, no PIN, no OTP, no payment inside the page. |
| Payment instruction | `/order/` | Amount, Vodafone Cash number `01011673107`, the order reference as the transfer note, and a prefilled WhatsApp handoff. |
| Self-service delivery | `/order/` + `POST /api/admin/confirm` | Confirming payment mints the buyer's link in the same write. The buyer's own page (same link, nothing re-entered) shows the download as soon as the file is in the bucket, and polls every 15 seconds while it waits. The read is `no-store`, so a confirmed order never shows a cached "awaiting payment". |
| One tap to the buyer | `/admin/` | A single button opens the seller's own WhatsApp to the buyer's number with an Arabic message ready: order reference, product name, the buyer's download link and its expiry. Nothing is sent from our side. |
| State machine | `assets/commerce/commerce.js` + `functions/api/_lib.js` | `draft → awaiting_payment → paid → delivered`, plus `cancelled` and `expired`. `paid` is reachable only through `POST /api/admin/confirm`, which needs the seller's passphrase. Nothing in a browser can mark an order paid. |
| Seller page | `/admin/` | Asks for the store passphrase, keeps it in `sessionStorage` for the tab, and sends it as `x-seller-passphrase` on every call. The page contains no secret: without the passphrase every endpoint answers 401. |
| Delivery | `/delivery/?ref=…&t=…` | The page asks `GET /api/download?…&check=1` and shows the state the **server** reports. The download itself goes through `GET /api/download`, which verifies the signature, the expiry, the revocation and that the link belongs to that order before streaming the file. |

## The four endpoints

| Endpoint | Who may call it | What it does |
| --- | --- | --- |
| `POST /api/orders` | anyone | Validates the cart against the registry, validates the customer, writes `order:<ref>` and `buyer:<sha256(token)>`. Refuses unknown products, a bad phone, an empty cart, more than 10 lines. |
| `GET /api/orders?ref=&token=` | the buyer who placed it | Returns the order with phone and email masked. A wrong or missing token is a 404, not a hint. |
| `GET /api/admin/orders`, `POST /api/admin/confirm`, `POST /api/admin/delivery`, `DELETE /api/admin/delivery` | the seller only | List orders, move `awaiting_payment → paid`, issue a link (`dl:<tokenId>`, expiry ≤ 720 hours, HMAC over `tokenId.reference`), revoke it. |
| `GET /api/download?ref=&t=` | anyone holding a live link | Verifies HMAC signature, order match, revocation and expiry, then streams the object from the `FILES` bucket. `&check=1` returns the same verdict as JSON for the delivery page. |
| `PUT /api/admin/upload?ref=` | the seller only | Takes the package bytes straight into the bucket as `<reference>/package.zip`. `GET` on the same path reports whether the file exists and its size. |

Bindings the functions need (Cloudflare → Pages → Settings → Variables and Bindings):

| Name | Kind | Why |
| --- | --- | --- |
| `ORDERS` | KV namespace | Orders and delivery tokens. |
| `SELLER_PASSPHRASE` | secret | The seller gate. Long random string; never in the repo. |
| `DOWNLOAD_SECRET` | secret | HMAC key for delivery tokens. Rotating it invalidates every live link. |
| `FILES` | R2 bucket (optional) | The files themselves. Without it a link answers 503 instead of pretending to download. |

## Tests

| Script | What it proves |
| --- | --- |
| `qa/commerce-qa.mjs` (38 checks) | Totals, references, the state machine, the payment instruction, the buyer WhatsApp message and number normalisation, and that the client module no longer exports any token signer or order creator. |
| `qa/commerce-api-qa.mjs` (42 checks) | The handlers directly: create, an unpaid order with no link anywhere, seller gate, confirm-and-mint, upload, download, wrong order, tampered, revoked, expired, unconfigured bindings. |
| `qa/commerce-e2e-qa.mjs` (44 checks) | The same path over real HTTP against `qa/commerce-dev-server.mjs`, which mounts the real handlers with an in-memory KV and an in-memory bucket. |
| `/tmp/e2e-ui.mjs` (37 checks × desktop + 390px) | A real headless Chrome drives the pages: add to cart, checkout, an unconfirmed order with no link in the page source, a refused confirm from the page, seller login with a wrong and a right passphrase, one confirmation, the WhatsApp message contents, the buyer page turning into a working download after the upload, tampered and wrong-order links, revoke, and the buyer page dropping the link. |

`qa/commerce-dev-server.mjs` is a local stand-in for Pages: static files from the
repo root plus `/api/*` wired to the same functions. It is how the browser checks
run before anything is deployed.

## What is still open

- **A passphrase is not authentication.** It is one shared secret, it does not
  identify who used it, and it cannot be revoked per device. Phase 3 replaces it
  with a real login (Cloudflare Access or an account table with hashed passwords).
- **No payment gateway.** Vodafone Cash transfer, confirmed by hand. Nothing here
  treats a transfer as received until the seller confirms it.
- **The package is uploaded per order.** The panel has one file picker and one
  upload button; the file lands at `<reference>/package.zip`. There is no product
  level package yet, so a second order of the same product needs its own upload.
  Uploading a product package once per product is the next step, not this one.
- **A link lives 72 hours by default** (1 to 720 hours when the seller re-issues).
  The seller can revoke it at any time; a revoked or expired link disappears from
  the buyer's page and answers 410.
- **The delivery link is a bearer token.** Anyone it is forwarded to can use it
  until it expires or is revoked. That is why the default lifetime is short.
- **KV is eventually consistent.** A confirmation written in one region can take a
  moment to be visible elsewhere. Fine for this volume; worth knowing.

## Deliberately not built

No card data, no OTP, no PIN, no "payment received" screen that the buyer can
trigger, no public page that can mint a link, no third-party analytics on the
order pages, and no tax or shipping line the store does not actually charge.
