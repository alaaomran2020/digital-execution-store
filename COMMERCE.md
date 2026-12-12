# Commerce (phase 2)

The store is a static site on GitHub Pages. This document says exactly what the
commerce layer does today, where the static host stops being enough, and what the
smallest honest next step is.

## What exists now

| Piece | Where | What it really does |
| --- | --- | --- |
| Cart | `assets/commerce/commerce.js` + `/cart/` | Lines in `localStorage` (`de:cart:v1`), quantities 1–20, totals computed from the registry price, survives a refresh, one column on a phone. |
| Checkout | `/cart/` | Name, phone, email + the cart. Creates an order with a unique reference (`DE-YYMMDD-XXXX`) and lands on `/order/?ref=...`. No card data, no PIN, no OTP, no payment inside the browser. |
| Order record | `/order/`, `localStorage` (`de:orders:v1`) | The order exists as a record with a state and a history, on the device that created it. |
| Payment instruction | `/order/` | Amount, Vodafone Cash number `01011673107`, and the order reference as the transfer note. The WhatsApp handoff is prefilled with the whole order. |
| State machine | `commerce.js` | `draft → awaiting_payment → paid → delivered`, plus `cancelled` and `expired`. `paid` is reachable only with actor `seller`; the buyer's browser cannot mark an order paid, and no code treats a screenshot or a client signal as proof. |
| Admin | local file only (not published) | Lists the orders on that machine, imports an order pasted as JSON, marks it paid, issues a delivery link with an expiry, revokes it. It is deliberately **not** part of the published site: a public page that can mint delivery links would let any visitor forge one. |
| Delivery | `/delivery/?ref=…&t=…` | Accepts a link only when the order is `delivered`, the token equals the one the seller issued, it is not revoked, and it has not expired. Otherwise it says which check failed. |

`qa/commerce-qa.mjs` tests the core in node (34 checks). `test-commerce.mjs`
drives the whole path in headless Chrome, desktop and 390px (23 checks).

## The limit, stated plainly

A static host cannot hold a shared order record, and it cannot gate a file.

- **Orders live on one device.** The buyer's order record is in their browser; the
  seller's copy is in his browser after he pastes the WhatsApp text (or opens the
  order on the same device). There is no server that both sides read. Clearing
  browser data loses the record, and two devices do not see the same orders.
- **Nothing that mints a delivery link is published.** The admin tool lives on the seller's machine only. Until phase 3 gives it real authentication it does not ship to the site, so an anonymous visitor has nothing to open and nothing to mint.
- **The delivery link proves the seller issued it, not that the file is private.**
  The page compares the link with the token it stored when the seller issued it, so
  a forged, revoked or expired link is refused. But if the file itself sat on the
  public host, anyone with its URL could fetch it. So the files stay off the public
  host and are sent on WhatsApp after confirmation, which is what happens today.
- **Nothing here can charge or verify a payment.** That is by design: Vodafone Cash
  to the owner's number, confirmed by him.

## The smallest honest upgrade

One server-side function and one private bucket, both free at this volume:

1. `POST /orders` — creates the order server-side and returns the reference. The
   buyer's page keeps the reference, not the source of truth.
2. `GET /admin/orders` — lists orders for the seller, behind his own login.
3. `POST /orders/:ref/confirm` — the only path to `paid`, callable only by him.
4. `GET /delivery/:token` — a short-lived signed URL (for example Cloudflare R2 or
   S3 presigned, 15 minutes) that streams the file and never exposes a stable path.

Cloudflare Pages Functions + R2 on the free tier covers all four without a card.
It changes hosting configuration, which the owner has ruled out for now, so the
current design keeps every one of those calls behind a single boundary:
`createOrder`, `transition(order, to, actor)`, `signDeliveryToken`/`verifyDeliveryToken`.
A gateway later replaces the payment instruction and the `paid` transition only;
the cart, the order shape, the admin and the delivery page stay as they are.

## Deliberately not built

- No payment gateway, no keys, no merchant account.
- No order database, no fake backend, no paid service.
- No full admin panel (phase 3): the current page is the minimum that can mark an
  order paid and hand out a link.
- No stock for digital products (unlimited by nature); physical stock is not
  invented for a catalogue that has no physical products yet.
