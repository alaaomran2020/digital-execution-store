# Redesign v2 (606b1f5) in the Graphite & Cobalt palette — preview only

Base: `../live-worker-20261231-hardened/` (the deployed live build + security/a11y pass).
Applied: the visual layer from `606b1f5` ("visible redesign v2"), recoloured to the live palette.

- Dark editorial hero: graphite gradient (`#0d1014 → #171b22 → #1b2a5e`) with cobalt radial glows,
  light-blue accents (`#8fb0ff` for the emphasised headline, `#cfdcff` for the badge).
- Quick category chips under the search (operations / business / creative / free) that drive the
  existing `setCat`/`setType` + `go('store')` functions.
- Offset-shadow panel with the "لوحة شغلك" chip, cobalt offset (`#1859f8`).
- Featured first product card (two columns, horizontal layout), three-column catalogue grid,
  white panels for the tools and prices sections, navy step cards.
- Absolute image URLs (`IMG()` helper) so covers load on any host, including the preview worker,
  whose `workers.dev` host does not serve `/assets/*`.

No content, order, copy or function change. `ALLOW_SANDBOX_PAYMENT` stays as the preview binding.
Not deployed to the live Worker; live stays on version `b9d9389c`.

## Hero product: مساعد البيع أونلاين (social-seller-ecommerce-os)

Per Alaa's decision, `social-seller-ecommerce-os` is the hero:
- `data.products` is sorted once in `load()` so the hero id comes first, which puts it at the
  top of the hero's "الأكثر طلبًا" list, first in the catalogue grid (the featured two-column
  card) and first in the prices table. No other product's content, price or copy changed.
- The featured card's cover is no longer the banner image. `heroCover()` renders a compact
  mock of the product's own dashboard instead: window chrome ("لوحة البيع أونلاين"), three
  stat tiles and a four-column orders table with status pills. Illustrative numbers only;
  it is a picture of the interface, not a claim about the product's data.
- `productCardHero()` swaps that cover into the normal card markup, so the featured card keeps
  its real title, description, meta, features, price and both buttons.

## Hero card image: real app screenshot (v6.1.0, orders screen)

- The hand-drawn mock is gone. The featured card now shows the real screenshot of the product's
  orders screen (dark mode, 22 orders), supplied by Alaa.
- It is embedded in `ui.js` as `HERO_SHOT` (a data URI of an 880x550 JPEG, ~51 KB), so the preview
  renders it without any new asset upload, and a later live deploy needs no asset step either.
- The featured card became a full-width card: screenshot across the top (751x470 at 1440), then
  title, description, meta, features, price and the two buttons underneath. On 390 the shot is
  334x210 with the body below.
- Card copy is untouched: name, description, price, format, language, version and features all
  come from the live `/api/catalog` (products.json) at request time.

## Grid and 1:1 covers

- `#store .grid{align-items:start}`: cards keep their own height, so the full-width hero card no
  longer stretches its row neighbour into a block of dead white space.
- `#store .card .cover{aspect-ratio:16/10;height:auto}` with `img{object-position:top center}`:
  the card slot matches `.pf-card-media` in `design-system/product-first.css`. The site covers are
  the web build at 1200x750 (16:10), which fill it exactly; verified box 379x237 at 1440 and
  362x226 at 390 with a 1200x750 source -> no crop, no stretch. The 1600x1600 covers are for
  social / marketplaces only.

- `#store .card .cover.hasimg .chip,#store .card .cover.hasimg .free{display:none}`: a card with
  cover art draws neither the category chip nor the free badge over the image; the card body
  already carries the category, "من غير دفع" and the price.

- `#store .card .cover.hasimg:after{display:none}`: the dark gradient made for the old text covers
  is off, so the app screenshots are not dimmed at the bottom.
