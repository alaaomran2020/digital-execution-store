# Crawl and index audit — raw run

`qa/seo-audit.mjs` reads the files the site serves and checks what a crawler reads
first on the pages meant to be found: home, catalogue, and every product page.

    TEST_VERBOSE=1 node qa/seo-audit.mjs
    node qa/seo-audit.mjs --json

`seo-audit.log` is the full run with one `ok` line per check (219). `seo-audit.json` is
the same run as data: one row per page with title and description length, h1 count,
structured-data types, robots, and image alt counts, plus the note list.

The other logs are the existing suites that also read these pages, run after the
change to show it broke nothing: `seo-visibility-qa` (which enforces the Organization
and WebSite identity on the home page), `premium-site-qa` (45 pages, 745 links),
`site-sections-qa` (96), `design-system-qa` (88), `m1m2-storefront-qa` (43), and the
storefront drift check (0 files).

What the audit found and what changed:

| found | fixed |
| --- | --- |
| the home page carried no structured data at all | one `@graph` block with Organization and WebSite |
| the home page had no twitter card and no `og:site_name` | both added |
| no product page carried the breadcrumb trail as data, although every one shows it | `BreadcrumbList` emitted by the storefront build for every product page |
| the catalogue's `ItemList` was there and correct | left alone |

Still a note, not a failure: the six paused products carry no canonical, no structured
data and no social tags. They are `noindex,nofollow`, so a crawler may not keep them;
their titles run 77-79 characters, which is long. Left as they are on purpose: adding
index metadata to a page nobody should index is work with no reader.
