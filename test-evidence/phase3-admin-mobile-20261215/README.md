# The seller panel on a phone — before and after, measured

`qa/admin-mobile-measure.mjs` opens the panel in Chrome at 360, 390 and 414 px with a
store that has six orders in it, logs in with the passphrase, and prints one row per
width: how many stat cards fit in a row, the first card's height, how many screens you
scroll before the first order, sideways overflow, the smallest touch target, the height
of the intro paragraph, and how many elements are sticky.

    node qa/admin-mobile-measure.mjs --widths 360,390,414
    TEST_VERBOSE=1 node qa/admin-mobile-qa.mjs      # 25 checks that hold the result

| measured | before | after |
| --- | --- | --- |
| stat cards in a row | 2 at 390, **1 at 389** | **2 at 360, 390 and 414** |
| first stat card height | 101 px | **82 px** |
| screens before the first order | **4.9** | **0.6** |
| sideways overflow | 0 at 390, **29 px at 389** | **0 at all three widths** |
| intro paragraph height | 80 px | **35 px** (clamped to two lines) |
| sticky elements | 0 | **2** (compact header, customer search) |
| smallest control | 46 px | 45 px (still above the 44 px thumb target) |

What changed, in `admin/index.html` only, layout and no data:

- The panel's cards became siblings instead of cards nested inside the summary card, so
  a phone can order them: summary, **orders**, customers, export, products, reset.
- The stat grid is `repeat(2, minmax(0,1fr))` under 600 px with tighter padding and a
  22 px number, so six cards take three short rows instead of six tall ones.
- The header is compact and sticky, and the intro paragraph clamps to two lines.
- The customer search sticks under the header while the list scrolls.
- Every control keeps a 44 px minimum, and long references wrap instead of pushing the
  page sideways.
- The per-product breakdown moved next to the product controls it describes; it was ten
  products of four lines each standing between the seller and his orders.

Screenshots: `adm-mobile-390-first.png` (first screen, 390), `adm-mobile-390-full.png`
(the whole page), `adm-mobile-360-first.png`, `adm-mobile-414-first.png`, and
`adm-mobile-desktop.png` for the desktop check.

Desktop was re-checked after the change: `admin-ui-qa` (15), `admin-manage-qa` (39) and
`admin-summary-qa` (17) all pass, and the desktop screenshot shows the same five-card
row with the sixth wrapping, as before.
