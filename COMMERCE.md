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
`DOWNLOAD_SECRET`, an R2 bucket (`FILES`), and the three pages that were removed
from the site (`/cart/`, `/order/`, `/delivery/`, `/admin/`) restored from git
history at commit `42e28d1`. `DEPLOYMENT.md` has the dashboard steps.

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
