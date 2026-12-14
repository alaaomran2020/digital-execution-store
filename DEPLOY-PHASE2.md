# نشر المرحلة ٢ — الخطوات الجاهزة

## ٠. تحذير قبل أي نشر
`wrangler.toml` **ما بيعلنش** أي binding أو id. أول نشر ليه وهو فيه placeholder بيرفضه Cloudflare بخطأ
`Error 8000022: Invalid KV namespace ID`. الـbindings بتتظبط على المشروع نفسه (شوف الخطوة ٢).

## ١. الموارد المطلوبة على Cloudflare
| النوع | الاسم | الاستخدام |
| --- | --- | --- |
| KV namespace | `ORDERS` | الطلبات، الجلسات، الحسابات، عدّاد التحميل، حدود المحاولات |
| R2 bucket | `digital-execution-files` | ملفات المنتجات ونسخ الطلبات |
| Secret | `SELLER_PASSPHRASE` | بوابة البائع (لوحة التحكم، التأكيد، الرفع) |
| Secret | `DOWNLOAD_SECRET` | توقيع روابط التحميل |
| Binding تلقائي | `ASSETS` | يوفره Pages لقراءة data/products.json |

## ٢. الأوامر
    npx wrangler login
    npx wrangler pages project create digital-execution-store --production-branch=production
    npx wrangler kv namespace create ORDERS
    npx wrangler r2 bucket create digital-execution-files   # اختياري: من غيره الملفات بتتخزن في KV
    npx wrangler pages secret put SELLER_PASSPHRASE --project-name digital-execution-store
    npx wrangler pages secret put DOWNLOAD_SECRET   --project-name digital-execution-store
    # اضبط الـbinding من إعدادات المشروع، مش من wrangler.toml:
    # Settings → Bindings → KV namespace، اسم المتغير ORDERS، واختار الـnamespace
    # (أو من الـAPI: PATCH /accounts/<id>/pages/projects/<project> → deployment_configs)
    npx wrangler pages deploy . --project-name=digital-execution-store

## ٣. التحقق بعد النشر (بالترتيب)
1. `GET /api/orders` لازم يرجّع **404 بجسم JSON** (مش صفحة HTML) — يعني الطلب وصل للدالة.
   لو رجّع صفحة 404 الثابتة يبقى الدوال مش منشورة، ولو رجّع 503 يبقى الـKV binding ناقص.
2. `POST /api/auth/register` بجسم صحيح لازم يرجّع 201.
   **ملاحظة متحققة:** على خطة Workers المجانية بيرجع **500 بـ`error code: 1101`**، لأن PBKDF2
   بـ210 ألف دورة بيتعدى حد الـ10 مللي CPU. الحسابات محتاجة خطة Workers المدفوعة (5 دولار)،
   أو تقليل دورات الـKDF، أو الاستغناء عن الحسابات.
3. ارفع ملف منتج من اللوحة: `PUT /api/admin/upload?slug=restock-desk`.
4. اعمل طلب تجريبي، أكّده من اللوحة، ونزّل الملف — لازم البايتات تكون مطابقة.
5. بعد كده بس: `commerceBackend: true` في data/storefront-mode.json و`node qa/storefront-build.mjs --write` وانشر تاني.

## ٤. نقطة حرجة
الموقع الحالي مستضاف على GitHub Pages (الدليل: هيدرز `x-github-request-id` و`via: varnish`، وملف CNAME في الريبو، و/api/orders بيرجع 404).
GitHub Pages بيقدّم ملفات ثابتة بس ومش بيشغّل functions/. يعني الاستضافة لازم تتنقل لـCloudflare Pages قبل تشغيل السلة، وإلا أزرار السلة هتودي على 404.

## ٥. الرجوع في دقيقة
1. أسرع رجوع: Pages → Deployments → اختار النشر السابق → Rollback.
2. رجوع محلي: `commerceBackend: false` + `node qa/storefront-build.mjs --write` + نشر.
3. رجوع كامل للاستضافة القديمة: رجّع الـDNS في Cloudflare لمشروع GitHub Pages.
4. البيانات (الطلبات والحسابات في KV) متتمسحش في أي خطوة.
