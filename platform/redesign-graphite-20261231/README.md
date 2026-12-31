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
