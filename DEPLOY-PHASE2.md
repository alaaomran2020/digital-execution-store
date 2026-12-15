# نشر المرحلة ٢ — الخطوات الجاهزة

## ٠. تحذير قبل أي نشر (متحقق على نشر حقيقي)
**الريبو مفيهوش `wrangler.toml` عن قصد.** الملف لما يكون موجود، Pages بتاخد الـbindings المكتوبة فيه
**كقائمة كاملة** وبتستبدل بيها إعداد المشروع:

- لو فيه `id = "REPLACE_WITH_KV_NAMESPACE_ID"` → النشر بيفشل في مرحلة deploy بالخطأ
  `Error 8000022: Invalid KV namespace ID`.
- لو فيه بدون أي binding → النشر بينجح بس **بيمسح** ربط الـKV من البيئة، وأول طلب بيفشل بـ`500 error code: 1101`.
- لو مش موجود → إعداد المشروع بيفضل زي ما هو، والنشر بينجح.

عشان كده الإعداد كله على المشروع نفسه (شوف الخطوة ٢)، ولو رجّعت الملف يوم ما لازم تعلن فيه كل الـbindings.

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
    # إعداد المشروع (مرة واحدة، من الداشبورد أو الـAPI):
    #   Framework preset: None · Build command: فاضية · Output directory: /
    #   Settings → Bindings → KV namespace، اسم المتغير ORDERS، واختار الـnamespace
    #   Settings → Environment variables → SELLER_PASSPHRASE و DOWNLOAD_SECRET (نوع Secret)
    # ممنوع تكتب الأسرار بـPATCH على المشروع — شوف «الأسرار: كتابة بس» تحت.
    npx wrangler pages deploy . --project-name=digital-execution-store

## ٢-أ. الأسرار: كتابة بس، وممنوع الـread-then-write
حادثة 2026-12-15 (مشروع المعاينة): حد عمل `GET` على إعدادات المشروع، والـAPI رجّع قيمة كل سر
فاضية (`""`)، وكتب نفس الإعدادات رجوع بـ`PATCH`. الـ`PATCH` بيستبدل خريطة `env_vars` كلها،
فالأسرار رجعت فاضية = اتمسحت. القيم مش قابلة للاسترجاع — لازم تتكتب من جديد.

القواعد:
- **قراءة السر مستحيلة بالتصميم**: الـAPI ما بيرجّعش القيمة ولا الطول ولا البصمة. متحاولش تستنتجها
  ومتخزّنهاش في أي مكان.
- **كل كتابة سر من wrangler** (write-only):
      npx wrangler pages secret put NAME --project-name digital-execution-store
      npx wrangler pages secret delete NAME --project-name digital-execution-store
- **أي `PATCH` بـ`deployment_configs.env_vars` على مشروع فيه أسرار = مسح ليها**، لأن القيم مش
  موجودة عشان تتبعت تاني. لو محتاج تغيّر متغير عادي في مشروع فيه أسرار: من الداشبورد، أو من مشروع
  من غير أسرار — مش بـPATCH مبني على `GET`.
- `node scripts/cloudflare-env.mjs status` بيقول `configured` / `missing` بس، من غير أي قيمة.
- `node scripts/cloudflare-env.mjs set|delete` بيرفض أي عملية هتمسح سر (حتى الحذف الصريح لو فيه سر
  تاني هيتمسح معاه)، والحذف محتاج `--confirm NAME`.
- **الأداة بتفشل مقفولة:** أي استجابة غير متوقعة — شكل ناقص، جسم مش JSON، نوع متغير مش معروف،
  API مش متاح، أو خيار مش معروف — بتوقف العملية **قبل** أي كتابة، ومفيش أي قيمة سر بتظهر في أي
  رسالة أو لوج (الأداة بتمسح أي قيمة اتديتها من الرسائل).
- الاختبار: `node qa/secrets-guard-qa.mjs` — 25 فحص على API وهمي بيحاكي نفس السلوك، وفيهم إعادة
  إنتاج الحادثة نفسها.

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
