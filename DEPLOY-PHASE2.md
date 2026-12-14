# نشر المرحلة ٢ — الخطوات الجاهزة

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
    npx wrangler pages project create digital-execution-store --production-branch=main
    npx wrangler kv namespace create ORDERS
    npx wrangler r2 bucket create digital-execution-files
    npx wrangler pages secret put SELLER_PASSPHRASE --project-name digital-execution-store
    npx wrangler pages secret put DOWNLOAD_SECRET   --project-name digital-execution-store
    # حط رقم الـKV في wrangler.toml مكان REPLACE_WITH_KV_NAMESPACE_ID
    npx wrangler pages deploy . --project-name=digital-execution-store

## ٣. التحقق بعد النشر (بالترتيب)
1. `GET /api/orders` لازم يرجّع 405 (مش 404) — يعني الدوال شغالة.
2. `POST /api/auth/register` بجسم صحيح لازم يرجّع 201.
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
