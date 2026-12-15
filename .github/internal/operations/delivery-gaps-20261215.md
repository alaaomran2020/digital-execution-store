# Delivery gap: seven published products have no package to send

Date: 2026-12-15
Branch: `delivery/packages-20261215` (from `255174d`)
Status: open — blocked on product files, not on code

## What the delivery flow already is

Nothing needs to be built to serve a package. The flow is fixed in code:

- A package is one ZIP per product at the key `products/<slug>/package.zip`
  (`functions/api/_lib.js`, `productFileKey`).
- The seller puts it there with the existing endpoint
  `PUT /api/admin/upload?slug=<slug>` (`functions/api/admin/upload.js`).
- Every order of that product is then served that file by `/api/download`,
  named `<slug>-package.zip`, after the payment is confirmed.
- `GET /api/admin/library` lists every published product with `ready` and `size`.

So a product can be fulfilled the moment its ZIP is uploaded. The seven below have
no ZIP and no product files to build one from.

## The eleven published products, checked one by one

| Product | Version | Product file that exists | Package |
| --- | --- | --- | --- |
| restock-desk | 1.2.2 | `restock-desk` repo, release `v1.2.2` (`ReStock_Desk_v1.2.2_Commercial.zip`, 44,460 B) | yes |
| freelancer-business-os | 5.3.0 | `digital-execution-products-private`, `app/index.html` | yes, `…-v5.3.0.zip` |
| social-seller-ecommerce-os | 4.3.0 | same repo, `app/index.html` | yes, `…-v4.3.0.zip` |
| professional-services-office-os | 8.2.0 | same repo, `app/index.html` (`release.json` says 8.2.0) | stale: only `…-v1.0.0.zip` exists |
| inventory-system | 2.17.1 | none | **no** |
| sales-invoicing-system | 2.17.1 | none | **no** |
| expenses-profit-system | 2.17.1 | none | **no** |
| wholesale-accounts-system | 2.17.1 | none | **no** |
| business-excel-bundle | 2.17.1 | none (it is the four above, so none either) | **no** |
| utility-billing-system | 1.0.0 | none | **no** |
| business-os-unified | 1.0.0 | none (its three component apps exist separately) | **no** |

Searched and came up empty for the seven:

- the public store repo, every branch and the whole history (no `.xlsx`, no app source);
- `digital-execution-products-private` (10 products, none of the seven);
- `restock-desk`, and every other repo on the account (no Excel or merged-OS source);
- the owner's Drive (generic third-party templates only, not these products).

## What each of the seven is, and what is missing

The six Excel products are sold as a workbook with named sheets, demo data and an
Arabic guide inside the file. Nothing in the repo or the private repos implements
them, and there is no workbook to copy, so a package would have to be a new build
of the product itself — product development, not packaging.

| Product | What the page sells | Missing |
| --- | --- | --- |
| inventory-system | 6-sheet workbook (dashboard, items, movement, reorder report, lists, guide), demo data 18 items / 28 movements | the workbook |
| sales-invoicing-system | 9-sheet workbook (sales dashboard, invoice, invoice log, lines, customers, items, company, lists, guide), print-ready invoice | the workbook |
| expenses-profit-system | 6-sheet workbook (profit dashboard, revenue, expenses, monthly summary, categories, guide), demo data 11 revenue / 28 expenses | the workbook |
| wholesale-accounts-system | 8-sheet workbook (accounts dashboard, customers, credit invoices, payments, aging, statement, lists, guide) | the workbook |
| business-excel-bundle | the four workbooks above at 499 EGP | the four workbooks |
| utility-billing-system | 6-sheet workbook (setup, subscribers, readings, invoices, collection, collection report), demo data 8 subscribers × 3 months | the workbook |
| business-os-unified | one app with the freelancer, online-selling and services-office blocks | the merged app; the three component apps exist at 5.3.0 / 4.3.0 / 8.2.0 |

## Why the packages are not committed to this repository

This repository is public and GitHub Pages serves every file in it. `AGENTS.md`
says paid files and commercial ZIPs must never be copied in, and the owner's
decision of 2026-12-12 (memory: `2026-12-12-digital-execution-public-repo-confidentiality`)
keeps internal material out of it. A ZIP committed here would be a free download of
a 299 EGP product, and a branch is not private either: anyone can fetch it.

So packages are built outside the published tree and uploaded straight to the
store. If the owner wants them versioned in a repo, the private products repo is
the one that already holds them (`products/<slug>/delivery/`).

## How each gap closes

Once a product's files exist in a source directory:

```
SELLER_PASSPHRASE=… node qa/delivery-package.mjs \
  --slug inventory-system --source /path/to/source \
  --upload --base https://digital-execution.cc
```

The tool builds the ZIP in the layout the packages on sale use, writes
`SHA256.txt` beside it and the per-file manifest inside it, and uploads it to the
existing key. `node qa/delivery-package.mjs --check --base … ` lists every published
product and exits non-zero while any of them has no package.

## Also found

`professional-services-office-os` is on sale as v8.2.0 but the only package in the
private repo is `professional-services-office-os-v1.0.0.zip`. Whichever file the
seller sends today, it is not the version the page advertises.
