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

# باك-إند الطلبات (شغال حاليًا)

الصفحات `/cart/` و`/order/` و`/delivery/` و`/admin/` بقت شغالة على السيرفر، وكل طلب
بيتسجل في KV ويتأكد من لوحة البائع. الإعداد الموجود في الإنتاج:

1. Cloudflare Pages: Framework preset = None، مفيش build command، Output = `/`،
   و`functions/` بتترصد لوحدها كـ Pages Functions.
2. KV namespace باسم `ORDERS-PROD` مربوط على بيئة الإنتاج (بيئة المعاينة ليها namespace
   مختلف، فالحاجات اللي بتترفع من `pages.dev` بتتكتب في نفس namespace الإنتاج لأن الدومين
   ده بيخدم بيئة الإنتاج).
3. الأسرار: `SELLER_PASSPHRASE` لكلمة سر لوحة البائع، و`DOWNLOAD_SECRET` لتوقيع روابط
   التحميل. `digital-execution.cc/api/admin/*` ورا Cloudflare Access كمان.
4. ملف كل منتج بيتخزن في KV على `products/<slug>/package.zip` مع فهرس
   `files:index:products/<slug>/package.zip`. لو اتربط R2 باسم `FILES` بيستخدمه بدل KV.
   رفع ملف لكل طلب لوحده (`<reference>/package.zip`) لسه موجود للطلبات اللي فيها أكتر من
   منتج أو لشغل مخصص.

من غير الخطوات دي الصفحات العامة بتشتغل عادي، بس الطلبات والتحميل مش هيشتغلوا.
