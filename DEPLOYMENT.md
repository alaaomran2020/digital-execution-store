# Deployment

## How the live site is served

Cloudflare Pages, project `digital-execution-store`, custom domain `digital-execution.cc`.
The project's production branch is **`production`**. `main` is staging: it builds a
preview deployment and serves nothing to buyers.

- `main` — every change lands here first, through a PR. Pages builds it as a preview.
- `production` — what the site serves. A change goes live when `main` is merged into it.
  A merge to `main` alone does **not** go live; that is the single most common mistake here.

## What a deploy is

- No build command, no framework, no output directory: Pages serves the repository root
  as-is, and picks up `functions/` as Pages Functions automatically.
- Two environments with separate bindings: the production environment holds the live
  `ORDERS-PROD` KV namespace, secrets `SELLER_PASSPHRASE` and `DOWNLOAD_SECRET`.
  `<project>.pages.dev` serves the production environment, which is why admin reads go
  through it; `digital-execution.cc/api/admin/*` additionally sits behind Cloudflare Access.
- GitHub Pages is not used for the live site.

## The gate before a merge

1. `node qa/store-qa.mjs` — must pass locally. It runs the storefront renderer in check
   mode (any hand edit the generator would undo is drift and fails), the paused-product
   guard, and the registry/catalog/sitemap consistency checks.
2. The PR's CI: Store QA, Premium Site Browser QA, and the Cloudflare Pages preview build.
3. Merge the PR to `main`, then merge `main` into `production` with a merge commit. The
   production build takes about 30-90 seconds; the Pages build for that commit is the
   record that it landed.

## Rollback

Merge nothing and revert the commit on `main`, then merge `main` into `production` again.
For a structural change, tag the pre-change commit first (`backup/<name>-<date>`) and push
the tag, so the rollback is a reset rather than a guess.

---

# الطلبات على واتساب (الوضع الحالي)

مفيش أي إعداد مطلوب. كل صفحة منتج فيها السعر وزرار واحد «اطلب على واتساب» بيفتح
واتساب صاحب المتجر برسالة جاهزة فيها اسم المنتج والسعر. الدفع على فودافون كاش،
والملف بيتبعت على واتساب.

المكان الوحيد اللي بيتغير لو حب يوصّل بوابة دفع حقيقية بعدين:
`qa/storefront-build.mjs` → الدالة `orderUrl` (وترجع رابط الدفع بدل رابط واتساب).

---

# (اختياري، غير مستخدم حاليًا) تشغيل باك-إند الطلبات

الكود موجود في `functions/` ومتختبر، بس مفيش صفحة بتستخدمه. لو اتحب يشتغل:

1. اربط الريبو كـ Cloudflare Pages (Framework preset: None، Build command فاضية، Output: `/`).
2. KV namespace وربطه باسم `ORDERS`.
3. سر `SELLER_PASSPHRASE` وسر `DOWNLOAD_SECRET`.
4. R2 bucket وربطه باسم `FILES` (ملف كل منتج على `products/<slug>/package.zip`).
5. رجّع صفحات `/cart/` و`/order/` و`/delivery/` و`/admin/` من تاريخ git عند الكوميت `42e28d1`.

من غير الخطوات دي الموقع شغال عادي بالكامل، ومفيش صفحة بترجع خطأ.
