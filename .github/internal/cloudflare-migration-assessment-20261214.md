# تقييم نقل استضافة digital-execution.cc إلى Cloudflare Pages

- **التاريخ:** 14 ديسمبر 2026
- **الحالة:** تقييم فقط. مفيش تنفيذ، مفيش تغيير DNS، مفيش لمس أي حساب على Cloudflare أو GitHub.
- **نطاق المستند:** الاستضافة (GitHub Pages ← Cloudflare Pages)، والدوال (Pages Functions)، وKV، وR2، والأسرار، والتوكن، والأمان، والمخاطر، وخطة الاختبار، وخطة الرجوع.
- **مرجع الكود:** `main` عند `a072ca6`، والمرحلة ٢ على `delivery/phase2-cart-orders-20261214` عند `236c8d0`.
- **مكان المستند:** `.github/internal/` لأن GitHub Pages ما بيقدّمش مجلد `.github` (متحقق: `/.github/internal/docs/brand-visual-system.md` بيرجع 404 على الموقع الحي). المستند فيه تفاصيل تشغيلية واستراتيجية، ودي حاجة داخلية بحسب قرار 12 ديسمبر.
- **تحديث (14 ديسمبر، بعد التقييم):** العيوب التلاتة اللي اتلقت هنا اتصلحت على فرع `delivery/phase2-hardening-20261214` في تلات كوميتات، كل واحد باختباره: `b6117ed` العدّاد ما بقاش بيمنع التسليم، `e6642f7` عدّاد محاولات على `/api/admin/*`، `218f892` هيدرات الأمان على كل `/api/*`. المستندات المرتبطة: `kv-vs-r2-files-assessment-20261214.md` (تخزين الملفات في KV بدل R2) و`cloudflare-dashboard-checklist-20261214.md` (اللي محتاجينه من الداشبورد).

---

## 1. الوضع الحالي (متحقق بأدلة حية)

| البند | الحالة المتحققة | الدليل |
| --- | --- | --- |
| الاستضافة | GitHub Pages خلف Cloudflare (DNS على Cloudflare، الأصل GitHub) | رؤوس الرد على `https://digital-execution.cc/`: `x-github-request-id`, `via: 1.1 varnish`, `x-served-by: cache-pdx12324-PDX` |
| DNS للـapex | سجلان A لـCloudflare: `104.21.45.129` و `172.67.214.79`، TTL 300 | استعلام `dns.google` نوع A |
| نوع السجل | proxied (السجل الأصلي مستور خلف Cloudflare) | العناوين دي عناوين Cloudflare anycast، مش عناوين GitHub |
| Nameservers | `clara.ns.cloudflare.com`, `lewis.ns.cloudflare.com` | استعلام NS |
| الريبو | `alaaomran2020/digital-execution-store` عام، 365 ملف، 32 ميجا، فيه `CNAME` = `digital-execution.cc` | `git ls-tree` و `du` |
| الكتالوج | 10 منتجات منشورة من 16 سجل، `productsVisible: true`، `commerceBackend: false` | `data/storefront-mode.json`, `data/products.json` |
| الدوال | مش منشورة، و`/api/*` بيرجع 404 | `GET /api/orders` → 404، `GET /api/stats?slug=restock-desk` → 404 |
| كود الدوال | موجود في الريبو لكن بيتقدّم كملفات ثابتة | `GET /functions/api/_lib.js` → 200 (14,850 بايت)، `GET /qa/storefront-build.mjs` → 200 |
| المستندات الداخلية | مش متاحة على الموقع | `/.github/...` → 404 |
| التخزين المؤقت | HTML بيرجع `cache-control: max-age=600` و `cf-cache-status: DYNAMIC` | رؤوس الرد |
| المرحلة ٢ | 16 ملف route و18 معالج، و`wrangler.toml` و`DEPLOY-PHASE2.md` و4 صفحات (`/cart/`, `/order/`, `/delivery/`, `/admin/`, `/account/`, `/reset/`) | فرع `delivery/phase2-cart-orders-20261214` |

**اللي بيحصل دلوقتي:** الموقع ملفات ثابتة بس. GitHub Pages ما بيشغّلش `functions/`، فكل `/api/*` بيرجع صفحة 404. السلة والطلبات والحسابات مبنية ومختبرة على الفرع، بس مستحيل تشتغل على الاستضافة الحالية. ده السبب الوحيد الحقيقي للنقل.

---

## 2. المعمارية

### 2.1 الوضع الحالي مقابل الهدف

| الطبقة | الحالي (GitHub Pages) | الهدف (Cloudflare Pages) |
| --- | --- | --- |
| الملفات الثابتة | GitHub Pages + Cloudflare CDN | Pages static assets + نفس شبكة Cloudflare |
| تنفيذ كود على السيرفر | لا يوجد | Pages Functions (نفس بيئة Workers) |
| تخزين الطلبات | لا يوجد | KV namespace باسم `ORDERS` |
| تخزين ملفات المنتجات | لا يوجد (الملفات بتتبعت على واتساب يدوي) | R2 bucket باسم `digital-execution-files` مربوط بالاسم `FILES` |
| أسرار السيرفر | لا يوجد | `SELLER_PASSPHRASE`, `DOWNLOAD_SECRET` |
| قراءة الكتالوج من السيرفر | لا يوجد | binding داخلي `ASSETS` (بيوفره Pages) |
| رابط الطلب | زر واتساب فقط | نفس زر واتساب، ولما يتفعّل: سلة وطلب وتأكيد دفع وتسليم |
| DNS | apex proxied إلى GitHub Pages | نفس السجل يتحول لمشروع Pages (Cloudflare بيعمله تلقائيًا) |

### 2.2 المكوّنات المطلوبة بأسمائها الدقيقة

الأسماء دي **لازم** تطابق الكود حرفيًا، لأن الكود بيقرأها من `env`:

| النوع | الاسم في الكود | الاستخدام في الكود | ملاحظة |
| --- | --- | --- | --- |
| KV namespace | `ORDERS` | الطلبات، توكنات المشترين، جلسات، حسابات، توكنات الاسترجاع، عدّاد التحميل، حدود المحاولات | `functions/api/_lib.js` و `_auth.js` |
| R2 bucket | `FILES` (اسم الـbucket: `digital-execution-files`) | ملفات المنتجات `products/<slug>/package.zip` ونسخ الطلبات `<reference>/package.zip` | **الاسم `FILES` مش `ASSETS`** |
| Secret | `SELLER_PASSPHRASE` | بوابة البائع على `/api/admin/*` عبر هيدر `x-seller-passphrase` | لازم يكون طويل وعشوائي |
| Secret | `DOWNLOAD_SECRET` | توقيع HMAC لروابط التحميل | تغييره بيلغي كل الروابط الشغالة |
| Binding داخلي | `ASSETS` | قراءة `/data/products.json` جوّه الـFunction | Pages بيوفره، مش بيتعمل يدويًا |

**تصحيح مهم:** في الطلب اللي وصلني كان مكتوب إن `ASSETS` هو ربط الـR2. الكود بيقول العكس: `ASSETS` هو الـbinding الداخلي للملفات الثابتة (بيُستخدم في `loadCatalogue`)، والـR2 اسمه `FILES`. لو اتربط الـbucket بالاسم `ASSETS`، الدوال هتقع عند أول قراءة للكتالوج. الاسم الصح موجود في `wrangler.toml` على فرع المرحلة ٢ ومطابق للكود.

### 2.3 مسار الطلب (من المتصفح لحد الملف)

```
[المتصفح]
   │  POST /api/orders  {items:[{slug,qty}], customer:{name,phone,email}}
   ▼
[Cloudflare edge: منطقة digital-execution.cc]
   │  _routes.json: /api/* فقط بيوصل للدالة، باقي المسارات ملفات ثابتة (مجانية)
   ▼
[Pages Function: functions/api/orders.js]
   │  1. loadCatalogue(env, request) → env.ASSETS.fetch('/data/products.json')
   │     السعر بيتقرأ من الريبو، وأي سعر جاي من المتصفح بيتم تجاهله
   │  2. validateCart (حد أقصى 10 أسطر، كمية 1..20) + validateCustomer (اسم/موبايل/إيميل)
   │  3. createOrder → computeTotals → makeReference
   ▼
[KV: ORDERS]
   │  put  order:<reference>   = الطلب كامل (JSON)
   │  put  buyer:<sha256(token)> = <reference>     ← التوكن نفسه مش متخزن
   ◄── الرد: {reference, state:"awaiting_payment", totals, buyerToken}
   │
   │  المشتري بيدفع ڤودافون كاش ويبعت على واتساب
   ▼
[البائع: POST /api/admin/confirm]  (هيدر x-seller-passphrase)
   │  confirmPayment: الحالة بتبقى paid + mintDelivery
   │  put order:<reference> (محدّث)
   │  put dl:<tokenId> = {reference, expiresAt, revokedAt}  ← TTL = مدة الصلاحية
   │  التوكن = tokenId + "." + HMAC(DOWNLOAD_SECRET, tokenId.reference)
   ▼
[المشتري: GET /api/download?ref=…&t=…]
   │  verifyDelivery: توقيع + سجل KV + إلغاء + انتهاء + ارتباط بطلب واحد
   │  resolveFile: <reference>/package.zip ثم products/<slug>/package.zip
   ▼
[R2: FILES]  ← get → stream
   │  bumpStats: put stats:<slug> = عدد التحميلات الحقيقي
   ◄── الملف + content-disposition: attachment
```

مسارات مساندة: `GET /api/stats?slug=` (عدّاد التحميل الحقيقي)، `GET /api/orders?ref=&token=` (المشتري يشوف طلبه)، `/api/auth/*` (تسجيل/دخول/خروج/me/استرجاع)، `/api/admin/*` (تأكيد، رفع، مكتبة، طلبات، إلغاء رابط، ملخص، إعادة تعيين).

### 2.4 اللي هيتغير في الكود

مفيش إعادة كتابة. المطلوب ثلاث حاجات بس:

1. `wrangler.toml` على `main` (موجود جاهز على فرع المرحلة ٢) مع `id` الحقيقي للـKV.
2. `_routes.json` صريح عشان الطلبات الثابتة تفضل مجانية ومتحسبش على Workers (الريبو مفيهوش الملف ده دلوقتي، والفرع كمان مفيهوش).
3. `commerceBackend: true` في `data/storefront-mode.json` + `node qa/storefront-build.mjs --write` بعد ما الدوال تتأكد إنها شغالة.

---

## 3. التكاليف الحقيقية

كل الأرقام من توثيق Cloudflare الرسمي (اللينكات في القسم 11). الخطة المجانية بتغطي الموقع الثابت بالكامل، والدفع بيبدأ بس لما نشغّل حاجات معينة.

### 3.1 حدود الخطة المجانية لكل خدمة

| الخدمة | الحد المجاني | التفاصيل المهمة |
| --- | --- | --- |
| Pages: طلبات الملفات الثابتة | **مجانية وغير محدودة** على المجاني والمدفوع | أي طلب ما بيستدعيش Function |
| Pages: بناءات (builds) | 500 بناء/شهر، بناء واحد متزامن، مهلة 20 دقيقة | البناء بيحصّل مع كل push على ريبو موصول |
| Pages: ملفات | 20,000 ملف، 25 ميجا كحد أقصى للملف | الريبو 365 ملف و32 ميجا كله، فمفيش مشكلة |
| Pages: مشاريع ودومينات | 100 مشروع/حساب، 100 دومين مخصص/مشروع | |
| Pages: الاحتفاظ بالنشر | 30 يوم + آخر 100 نشر + النشر الحالي | ده اللي بيحدد خيارات الرجوع |
| Functions (Workers Free) | **100,000 طلب/يوم**، 10 مللي ثانية CPU للطلب، 128 ميجا ذاكرة، 50 subrequest | العداد بيترجع 00:00 UTC |
| KV Free | 100,000 قراءة/يوم، **1,000 كتابة/يوم**، 1,000 حذف/يوم، 1,000 list/يوم، 1 جيجا تخزين | كتابة واحدة/ثانية على نفس المفتاح، 25 ميجا كحد أقصى للقيمة |
| R2 Free | 10 جيجا-شهر تخزين، 1 مليون عملية Class A/شهر، 10 مليون Class B/شهر، **خروج البيانات مجاني** | الحد المجاني للـStandard بس |
| حد المعدل (WAF) Free | قاعدة واحدة، الحقول المتاحة: Path و Verified Bot، العدّ بـIP، نافذة 10 ثواني، حجب 10 ثواني | ضعيف، ومش كفاية لوحده |

### 3.2 أسعار الخطة المدفوعة (لو احتجناها)

| الخدمة | السعر | المتضمن |
| --- | --- | --- |
| Workers Paid | **5 دولار/شهر كحد أدنى للحساب** | 10 مليون طلب/شهر، 30 مليون مللي-ثانية CPU/شهر |
| Workers: طلبات زيادة | 0.30 دولار لكل مليون طلب | |
| Workers: CPU زيادة | 0.02 دولار لكل مليون مللي-ثانية CPU | الحد الأقصى 5 دقايق CPU للطلب (الافتراضي 30 ثانية) |
| KV مدفوع | قراءات: 10 مليون/شهر + 0.50 دولار/مليون، كتابات وحذف وlist: 1 مليون/شهر + 5 دولار/مليون، تخزين: 1 جيجا + 0.50 دولار/جيجا-شهر | |
| R2 Standard | 0.0185 دولار/جيجا-شهر (الاشتراكات الجديدة من 1 يناير 2027)، Class A: 4.50 دولار/مليون، Class B: 0.36 دولار/مليون، الخروج مجاني | الاشتراكات القائمة قبل 2027-01-01 بتفضل بـ0.015 لحد 2027-03-15 |

### 3.3 إمتى نبدأ ندفع، وبكام

| السيناريو | التكلفة | ليه |
| --- | --- | --- |
| نقل الموقع الثابت لوحده (بدون سلة) | **صفر** | طلبات الملفات الثابتة مجانية وغير محدودة، ومفيش داعي لـR2 ولا KV |
| تشغيل السلة والطلبات بـKV بس (من غير حسابات) | **صفر** على الأغلب | المنطق كله HMAC وJSON، وده بيخلص في أقل من 10 مللي CPU بسهولة |
| تشغيل الحسابات (تسجيل/دخول) | **5 دولار/شهر على الأغلب** | الكود بيستخدم PBKDF2-SHA256 بـ210,000 دورة. ده غالبًا بيتعدى حد الـ10 مللي CPU في الخطة المجانية، والطلب هيفشل بخطأ 1102. لازم قياس فعلي قبل القرار (شوف 7-ج) |
| R2 | صفر تحت 10 جيجا، **بس لازم اشتراك R2** (بيتعمل checkout بوسيلة دفع حتى لو الاستخدام مجاني) | توثيق R2 بيقول لازم اشتراك R2 على الحساب |
| KV بعد 1,000 كتابة/يوم | جزء من الـ5 دولار + استهلاك | 1,000 كتابة ≈ 300+ طلب/يوم أو مئات محاولات الدخول |

**تقدير واقعي لحجمه:** متجر بـ15 منتج وزيارات محدودة. لو افترضنا 5,000 زيارة/شهر و100 طلب/شهر: الطلبات الثابتة صفر، طلبات الدوال في حدود مئات، كتابات KV في حدود 300-600/شهر، R2 في حدود 1-2 جيجا. **الفاتورة الشهرية = صفر، أو 5 دولار لو الحسابات اشتغلت على الخطة المدفوعة.** الرقم بالجنيه بيتحدد بسعر الصرف وقتها.

**أدوات ضبط الفاتورة:** Workers spending limit على الحساب بيوقف الاستدعاءات عند حد تحبه، منفصل عن حدود الطلبات والـCPU.

**أرقام بتخلي التكلفة تكبر (للمرجع):** أكتر من 100 ألف طلب دالة/يوم، أو أكتر من 1,000 كتابة KV/يوم، أو أكتر من 10 جيجا في R2، أو تعدّي 1 مليون Class A أو 10 مليون Class B في الشهر.

---

## 4. الصلاحيات والتوكن

### 4.1 نطاق التوكن المطلوب بالضبط

أقل صلاحية ممكنة لعمل الإعداد كله من غير لمس DNS:

| النطاق | الصلاحية | ليه |
| --- | --- | --- |
| Account | **Cloudflare Pages: Edit** | إنشاء المشروع، النشر، الأسرار، الـbindings |
| Account | **Workers KV Storage: Edit** | إنشاء KV namespace باسم `ORDERS` |
| Account | **Workers R2 Storage: Edit** | إنشاء bucket `digital-execution-files` |
| Zone | DNS: Edit | **مش مطلوب** في المسار الموصى به: إضافة الدومين من داخل مشروع Pages بتعمل سجل الـDNS تلقائيًا لأن المنطقة على نفس الحساب |

ملاحظات على النطاق:

- التوكن لازم يكون **Account-scoped** على حسابه بس (Resource = الحساب المحدد)، مش كل الحسابات.
- مفيش صلاحية Zone إلا لو هن automation للـDNS. الـDNS في المسار الموصى به بيتعمل من الداشبورد، وده أسلم.
- لو هنعمل توكن للتشغيل الآلي بس، ممكن نضيف IP allowlist وTTL قصير (يوم مثلًا) ونعمله جديد لكل مهمة.
- `Cloudflare Pages: Edit` صلاحية قوية: أي حد معاه التوكن يقدر ينشر كود على الموقع. تُعامل كبيانات إنتاج.

### 4.2 التخزين

| الطريقة | الاستخدام | ملاحظة |
| --- | --- | --- |
| `wrangler login` (OAuth) | الإعداد الأولي مرة واحدة من جهازه | **الأفضل**: مفيش توكن طويل الأجل متخزن أصلًا |
| توكن API محدود | automation أو تنفيذ من خارج جهازه | يتخزن في الـvault كـlogin (write-only، مفيش قراءة بعد الحفظ)، ويتقرأ في الأمر اللي محتاجه بس |
| ممنوع تمامًا | في الريبو، في `wrangler.toml`، في `data/*.json`، في أي ملف بيتنشر، أو في رسالة شات | |

### 4.3 دورة الحياة

1. توكن واحد للإعداد، ينتهي بعد ما الإعداد يخلص أو بعد مدة قصيرة.
2. توكن تاني (أو نفس الأول) للتشغيل الآلي لو احتجناه، بحد أدنى من الصلاحيات.
3. مراجعة كل توكنات الحساب كل 90 يوم، وحذف اللي مش مستخدم.
4. عند أي شك: revoke فورًا من داشبورد Cloudflare، وتغيير `DOWNLOAD_SECRET` و `SELLER_PASSPHRASE`.

---

## 5. الأمان

### 5.1 إدارة الأسرار

- الأسرار بتتحط بـ`wrangler pages secret put` أو من الداشبورد، وبتتخزن مشفرة، **وما ينفعش تقراها تاني بعد الحفظ** (زي الـvault بالظبط). الإعداد بيتم لكل بيئة على حدة (production وpreview).
- ممنوع أي سر في `wrangler.toml` أو في الكود أو في `data/`. الملف ده بيتنشر كملف ثابت على الموقع.
- `DOWNLOAD_SECRET`: مفتاح HMAC. تغييره بيلغي كل روابط التحميل الشغالة في نفس اللحظة (التوقيع مربوط بيه). خطة الدوران: ندوّره في وقت هادي، ونتوقع إن أي رابط لسه شغال هيقف، وأقصى مدة صلاحية للرابط 720 ساعة (الافتراضي 72).
- `SELLER_PASSPHRASE`: عشوائي 32 حرف على الأقل، ومحفوظ في الـvault. بيتقرأ من `sessionStorage` في تاب المتصفح بس (متحقق في `admin/index.html`)، وبيتبعت في هيدر `x-seller-passphrase` على HTTPS.
- الـ`env` في Pages بيوفر 64 متغير (5 كيلو لكل واحد) على الخطة المجانية، فمفيش ضغط.

### 5.2 حدود المعدل

الموجود في الكود دلوقتي (فرع المرحلة ٢، `functions/api/_auth.js`):

| العملية | الحد | النافذة |
| --- | --- | --- |
| تسجيل دخول | 8 محاولات لكل إيميل | 15 دقيقة |
| تسجيل حساب | 5 محاولات لكل إيميل | 15 دقيقة |
| طلب استرجاع كلمة السر | 3 محاولات لكل إيميل | ساعة |

الفجوات:

1. **`/api/admin/*` مفيهاش أي حد للمحاولات.** البوابة كلمة سر واحدة، ومفيش عدّاد عليها. ده أهم ثقب. الحل: قاعدة حد معدل على `Path` يخص `/api/admin/*` (الخطة المجانية بتسمح بقاعدة واحدة بس، ونافذتها 10 ثواني، فمش كفاية لوحدها) + عدّاد محاولات في KV على admin + كلمة سر طويلة.
2. حدود Cloudflare المجانية: قاعدة واحدة، عدّ بـIP، نافذة 10 ثواني، حجب 10 ثواني. مناسبة لصدّ الغباوة (flood) مش لهجوم توزّع على ساعات.
3. عدّادات KV نفسها بتتأثر بحد الكتابة اليومي: لو الـ1,000 كتابة/يوم خلصت، `noteAttempt` هيفشل، واللي بعده مش هيحصّل صح. الحل: try/catch حول عدّادات الأمان عشان ما تمنعش الدخول، أو خطة مدفوعة.

### 5.3 رؤوس الأمان

- `_headers` **ما بتتطبقش على ردود الـFunctions** (موثّق). أي هيدر مطلوب على `/api/*` لازم يتكتب جوّه الكود.
- المقترح: `strict-transport-security`، `x-content-type-options: nosniff`، `referrer-policy: strict-origin-when-cross-origin`، `x-frame-options: DENY` للصفحات الحساسة، و`cache-control: no-store` على كل `/api/*` (موجود جزئيًا في الكود).
- `x-robots-tag: noindex` على `/admin/`, `/account/`, `/reset/`, `/order/`, `/delivery/`, `/cart/`.
- **CSP**: الموقع مفيهوش أي سكربت طرف تالت (متحقق: مفيش gtag/analytics، بس روابط `wa.me` و`schema.org`)، فده بيخلي CSP واقعية. بس فيه سكربتات inline (3 في `index.html`)، فإما `'unsafe-inline'` مؤقتًا أو nonce. الحاجة الأهم: `/admin/` لازم يكون ليها CSP صارم لأن كلمة سر البائع بتقعد في `sessionStorage`، وأي XSS بيقراها.

### 5.4 فصل بيانات العملاء

| النوع | المكان | ملاحظة |
| --- | --- | --- |
| بيانات الطلب (اسم، موبايل، إيميل، الأصناف) | `order:<reference>` في KV | نص صريح. لازم سياسة احتفاظ وحذف |
| توكن المشتري | `buyer:<sha256>` في KV | التوكن الخام مش متخزن (كويس) |
| الجلسات | `session:<sid>` في KV، كوكي HttpOnly + Secure + SameSite=Lax | كويس |
| كلمات السر | `user:<email>` بـPBKDF2 + salt | كويس |
| توكنات الاسترجاع | `reset:<hash>`، مستخدمة مرة واحدة | كويس |
| الملفات المدفوعة | R2 `FILES` | **ممنوع** يتفتح `r2.dev` أو custom domain على الـbucket. الوصول الوحيد عبر `/api/download` |
| عدّاد التحميل | `stats:<slug>` | رقم حقيقي، مش مزروع (متحقق في `stats.js`) |

نقطة مهمة: KV مساحة واحدة للمشروع كله، مفيش عزل على مستوى العميل. الفصل الحقيقي لازم يكون في الكود (بادئات المفاتيح) وفي الصلاحيات (البائع بس بيقرأ كل الطلبات). ده مقبول لحجمه، بس لازم يتكتب في سياسة الخصوصية إن بيانات الطلب بتتخزن على Cloudflare.

### 5.5 منع الوصول غير المصرح

| السطح | الحماية الحالية | المطلوب قبل التشغيل |
| --- | --- | --- |
| `/api/admin/*` | كلمة سر في هيدر، مقارنة شبه ثابتة الوقت | عدّاد محاولات + قاعدة WAF + كلمة سر قوية |
| `/api/download` | HMAC + سجل KV + إلغاء + انتهاء + ربط بطلب واحد | تمام، ويفضل تحديد عدد مرات التحميل لكل رابط |
| ملفات R2 | مش متاحة عامة | تأكيد إن `r2.dev` مقفول ومفيش custom domain |
| `/admin/` صفحة | كلمة سر في المتصفح | Cloudflare Access على `/admin*` و`/api/admin*` كطبقة تانية (مجاني لحد عدد مستخدمين صغير، راجع الحد وقت التنفيذ) |
| Preview deployments | **عامة افتراضيًا** | إما Access على الـpreviews أو تعطيلها. أي preview URL بيشيل الصفحات كلها بما فيها `/admin/` |
| الـAPI عبر مواقع تانية | `sameOrigin` + مفيش CORS headers | تمام، بس `sameOrigin` بترجّع `true` لو الهيدر مش موجود، فالحماية معتمدة على المتصفح |

### 5.6 فجوة عملية لازمة تتصلح قبل التشغيل

في `functions/api/download.js`:

```js
await bumpStats(env, orderSlugs(order));
return new Response(object.body, {...});
```

العدّاد بيتكتب **قبل** تسليم الملف وبانتظار (`await`)، ومفيش `try/catch`. لو الكتابة فشلت (تعدّي 1,000 كتابة/يوم، أو كتابتين على نفس المفتاح في نفس الثانية)، الاستثناء بيطلع لفوق، والمشتري اللي دفع ما بياخدش ملفه. لازم العدّاد ما يمنعش التسليم أبدًا: `try { await bumpStats(...) } catch {}` أو `ctx.waitUntil(...)`.

---

## 6. مخاطر النقل

| # | الخطر | الأثر | التخفيف | إزاي نكتشفه |
| --- | --- | --- | --- | --- |
| 1 | توقف مؤقت وقت تحويل الـDNS | دقايق مش ساعات | تحويل في وقت زيارة منخفض، والسجل proxied فـTTL = 300 ثانية (Auto، مش قابل للتعديل) | مراقبة `curl -I` من أكتر من شبكة كل دقيقة |
| 2 | مش عارفين السجل الأصلي ورا الـproxy | منع الرجوع السريع | **قبل أي تغيير**: تصوير/تصدير سجلات الـDNS من الداشبورد (A أو CNAME، والقيمة، وproxied ولا لأ) | مراجعة بشرية للسجل قبل التحويل |
| 3 | تعارض `CNAME` | GitHub Pages بيفضل شايف نفسه مالك الدومين | نسيب ملف `CNAME` زي ما هو، ونسيب إعداد custom domain في GitHub Pages شغال لحد ما نستقر | فحص إعدادات GitHub Pages بعد أسبوع |
| 4 | فقدان بيانات | مفيش بيانات قديمة تتفقد أصلًا (KV وR2 جداد) | ما نمسحش مشروع Pages ولا نشر GitHub Pages | مقارنة عدد الطلبات قبل وبعد |
| 5 | فرق سلوك Functions عن بيئة التطوير | أخطاء تظهر في الإنتاج بس | `wrangler pages dev` بيحاكي KV وR2 محليًا، بس **من غير** حد CPU، ومن غير حد الكتابة/ثانية، ومن غير تأخير الاتساق. القياس الحقيقي على preview بس | قياس CPU على preview قبل الإنتاج |
| 6 | حد الـCPU في الخطة المجانية | التسجيل والدخول بيفشلوا (خطأ 1102) | قياس فعلي، ولو تعدّى: خطة مدفوعة 5 دولار أو تقليل دورات PBKDF2 (بأثر أمني) | قياس زمن CPU في Workers Logs |
| 7 | اتساق KV الضعيف (لحد 60 ثانية أو أكتر في مركز بيانات تاني) | مستخدم يسجل وبعدها يلاقي نفسه مش مسجل، أو طلب مش ظاهر للبائع فورًا | قبول السلوك، أو تحويل القراءات الحساسة لـDurable Object لو بقى مشكلة | اختبار من شبكتين مختلفتين |
| 8 | تغيّر سلوك الروابط `.html` | `/privacy.html` بقى بيحوّل لـ`/privacy` | تحديث `sitemap.xml` والروابط الداخلية للنسخة النهائية | زحف على preview ومقارنة الردود |
| 9 | مجلد `.github` | المستندات الداخلية **مش متاحة** على GitHub Pages (404)، ومش متأكد إن Pages هيخفيها | اختبار صريح على preview: `/.github/internal/...` لازم يرجّع 404. لو ظهر، ننقل المستندات لريبو خاص أو نستثنيها من النشر | طلب مباشر على الـpreview |
| 10 | كود السيرفر متاح كملف ثابت | `/functions/api/_lib.js` بيرجع 200 دلوقتي | بعد النقل المسار ده بيختفي لأن `functions/` بقت دوال. `/qa/*` هيفضل متاح (ما فيش مشكلة، الريبو عام أصلًا) | طلب المسارين قبل وبعد |
| 11 | التخزين المؤقت | CSS قديم يتخدم من الكاش (حصل قبل كده) | نفس أسلوب كسر الكاش بـversion query string | فحص `cf-cache-status` و`age` بعد النشر |
| 12 | تعطّل الدوال بسبب ربط ناقص | `/api/*` بيرجع 500 | `DEPLOY-PHASE2.md` فيه ترتيب تحقق صريح: `GET /api/orders` لازم يرجّع 405 مش 404 | قائمة التحقق في القسم 7 |

**اللي بيتغير في سلوك الموقع بعد النقل:**

- `/api/*` من 404 لردود JSON.
- `/functions/*` بيختفي من التقديم (بقى كود سيرفر).
- الصفحات `.html` في الجذر بقت بتحوّل للنسخة من غير امتداد.
- رؤوس الرد بتتغير (مفيش `via: varnish`، ومفيش `x-github-request-id`).
- 404 بيتخدم من `404.html` في الجذر (نفس السلوك، Pages بتدعمه، ووجود `404.html` في الجذر بيمنع fallback على `index.html`).

---

## 7. خطة الاختبار قبل التحويل (كلها على `*.pages.dev`)

الشرط: الدومين لسه على GitHub Pages، والاختبار على رابط preview/production بتاع المشروع. مفيش أي تغيير DNS في المرحلة دي.

### أ. تطابق الملفات الثابتة

- [ ] الصفحة الرئيسية + 10 صفحات منتج منشورة + `/products/` + `/guides/` + `/services/` + `/resources/` + `/tools/` كلها 200.
- [ ] `/privacy`, `/terms`, `/licenses` بتشتغل، و`/privacy.html` بتحوّل للنسخة من غير امتداد.
- [ ] مسار غلط بيرجع صفحة 404 المخصصة (مش `index.html`).
- [ ] `sitemap.xml` و`robots.txt` و`favicon.ico` و`google39220a0b92dd8b00.html` كلهم 200 وبمحتوى صحيح.
- [ ] `/.github/internal/...` بيرجع **404**.
- [ ] مفيش رابط داخلي مكسور (نفس فحص `qa/store-qa.mjs`).

### ب. سلوك المتجر

- [ ] كل صفحة منتج فيها السعر وزرار «اطلب على واتساب»، والرابط `wa.me/201011673107` والرسالة فيها اسم المنتج والسعر.
- [ ] المنتجات الموقوفة مش ظاهرة ومش قابلة للطلب.
- [ ] البحث والفلاتر العربية شغالة.
- [ ] RTL سليم على 390px و1440px، مفيش overflow أفقي.
- [ ] مفيش أخطاء console.

### ج. الدوال والبنية التحتية (الاختبار الحقيقي)

- [ ] `GET /api/orders` → **405** (مش 404 ومش 500). ده الدليل إن الدوال شغالة والـrouting صح.
- [ ] `POST /api/orders` بجسم غلط → 400 برسالة عربية واضحة.
- [ ] `POST /api/orders` بجسم صحيح → 201 مع `reference` و`buyerToken`، والسعر مطابق للكتالوج مش للجسم.
- [ ] `POST /api/orders` بسعر مغيّر في الجسم → السعر الصح من `products.json` (اختبار تلاعب سعر).
- [ ] `GET /api/stats?slug=restock-desk` → 200 و`downloads: 0` قبل أي تحميل.
- [ ] `GET /api/download?ref=x&t=y` → 403 (توقيع غلط)، و`?check=1` → 403 كمان.
- [ ] `/api/admin/summary` بدون هيدر → 401، وبكلمة سر غلط → 401، وبالصح → 200.
- [ ] `/api/auth/register` → 201 + كوكي `de_session`، و`/api/auth/me` → 200، و`/api/auth/logout` → 200.
- [ ] **قياس CPU**: من Workers Logs، سجّل زمن CPU لـ`register` و`login`. لو أكتر من 10 مللي، الخطة المجانية مش هتشتغل للحسابات.
- [ ] **قياس الاستدعاءات**: افتح صفحة منتج كاملة، وتأكد إن طلب واحد بس دخل الدالة (يعني `_routes.json` بيستثني الملفات الثابتة)، وإن الطلبات الثابتة مش بتتحسب.
- [ ] **عدّاد التحميل لا يمنع التسليم**: حمّل نفس الملف مرتين في نفس الثانية → لازم ينجح الاتنين.
- [ ] **رفع وتحميل**: ارفع ملف منتج من اللوحة، اعمل طلب، أكّده، نزّل، وقارن البايتات (hash).
- [ ] **R2 مقفول**: رابط `r2.dev` للـbucket لازم يرجّع 403/404 أو يكون مقفول أصلًا.
- [ ] **الروابط**: رابط تحميل منتهي → 410، ورابط ملغي → 410، ورابط لطلب تاني → 403.
- [ ] **الرؤوس**: `/api/*` فيها `cache-control: no-store`، و`/admin/` فيها `noindex`، وHSTS موجود.
- [ ] **preview**: تأكد إن preview URL إما محمي بـAccess أو مقفول.
- [ ] **الأداء**: قارن TTFB بين الاستضافة القديمة والجديدة على نفس الصفحات.

### د. اختبارات الريبو الموجودة

- [ ] `node qa/store-qa.mjs`
- [ ] `node qa/commerce-api-qa.mjs` و`commerce-e2e-qa.mjs` و`accounts-api-qa.mjs`
- [ ] `node qa/static-mode-qa.mjs` (النسخة اللي على فرع المرحلة ٢)
- [ ] `node qa/seo-visibility-qa.mjs`

---

## 8. خطة الرجوع

### 8.1 قبل ما نبدأ (شرط أساسي)

1. تصدير/تصوير سجلات الـDNS الحالية من داشبورد Cloudflare: نوع سجل الـapex، قيمته، proxied ولا لأ. **من غير ده، الرجوع بيبقى تخمين.**
2. تأكيد إن إعداد custom domain في GitHub Pages لسه شغال، وإن ملف `CNAME` في الريبو موجود.
3. تصوير إعدادات GitHub Pages (branch، folder، HTTPS).

### 8.2 مستويات الرجوع

| المستوى | الحالة | الخطوات | الوقت |
| --- | --- | --- | --- |
| 1. رجوع نشر | خطأ في محتوى أو كود بعد النشر | Pages → Deployments → النشر السابق → Rollback | أقل من دقيقة |
| 2. إطفاء الدوال | خطأ في الـAPI بس، والموقع الثابت سليم | `commerceBackend: false` + `node qa/storefront-build.mjs --write` + نشر | 2-3 دقايق |
| 3. رجوع كامل للاستضافة القديمة | مشكلة في Pages نفسه | رجّع سجل الـDNS لقيمته المصوّرة (GitHub Pages)، سيب الدومين مخصص في Pages مكانه لحد ما تتأكد | دقايق للـDNS (TTL 300) + احتمال لحد ساعة لشهادة HTTPS بتاعة GitHub Pages |
| 4. رجوع البيانات | بيانات اتحذفت بالغلط | KV وR2 مستقلين عن الاستضافة، فالرجوع مش بيمسحهم. النسخ الاحتياطي لازم يكون قبل أي عملية حذف | حسب النسخة |

### 8.3 اللي بيتمسح واللي بيفضل

| العنصر | لو رجعنا DNS بس | لو مسحنا مشروع Pages |
| --- | --- | --- |
| الموقع الثابت | بيرجع على GitHub Pages | **بيتمسح** (المشروع ونشراته وروابط preview) |
| طلبات KV والحسابات | **تفضل** | تفضل (الـnamespace مستقل عن المشروع) |
| ملفات R2 | **تفضل** | تفضل (الـbucket مستقل) |
| الأسرار | تفضل في المشروع | تروح مع المشروع |
| روابط التحميل الشغالة | تفضل شغالة (التوقيع مش مربوط بالدومين) | تفضل شغالة |

**قاعدة:** ما نمسحش مشروع Pages ولا نلغي ربط GitHub Pages قبل أسبوعين تشغيل نظيف على الأقل. التكلفة صفر، والفايدة إن الرجوع يبقى دقيقة.

---

## 9. التسلسل المقترح (قرارات، مش تنفيذ)

الأنسب إننا نفصل حاجتين اتربطوا في الطلب: **نقل الاستضافة** و**تشغيل الباك-إند**. النقل لوحده تقريبًا بلا مخاطرة، وتشغيل الدوال هو اللي فيه القرارات.

| المرحلة | اللي بيحصل | القرار المطلوب منك | المخاطرة |
| --- | --- | --- | --- |
| 0 | تصوير الـDNS وإعدادات GitHub Pages | موافقة على الخطوة | صفر |
| 1 | إنشاء مشروع Pages على `main`، ربط الريبو، تجربة على `*.pages.dev` بس | موافقة | صفر (الدومين لسه على GitHub) |
| 2 | قائمة الاختبار (أ) و(ب) و(د) على `pages.dev` | موافقة | صفر |
| 3 | تحويل الدومين لـPages من داخل المشروع | **قرارك**: نتحول ولا نستنى | منخفضة، وقابلة للرجوع في دقايق |
| 4 | KV + R2 + الأسرار + `_routes.json` + قياس CPU على preview | **قرارك**: خطة Workers مدفوعة 5 دولار لو القياس طلب كده | منخفضة (preview بس) |
| 5 | تفعيل السلة/الحسابات (`commerceBackend: true`) | **قرارك**: نفعّلها ولا نستنى | متوسطة (أول مرة بيانات عملاء حقيقية) |

**توصيتي:** المراحل 0-3 تستحق تتعمل دلوقتي لو ناوي يفعّل السلة، لأنها بتحرك الموقع لبيئة تقدر تشغّل الدوال، وبلا تكلفة. المرحلتين 4 و5 لازم يتأجلوا لحد ما قرار الـ5 دولار يتاخد بناءً على قياس CPU فعلي، لأن الحسابات على الخطة المجانية غالبًا هتفشل.

---

## 10. فجوات لم أتحقق منها

1. **الحساب اللي فيه منطقة `digital-execution.cc`**: مش متأكد إنه نفس الحساب اللي هيتعمل عليه مشروع Pages. Pages بتحتاج المنطقة على نفس الحساب للدومين الرئيسي. لازم تأكيد من الداشبورد.
2. **السجل الأصلي ورا الـproxy**: مش معروف من برّه (A لـGitHub IPs ولا CNAME لـ`*.github.io`). لازم قراءة من الداشبورد، ودي أساس خطة الرجوع.
3. **زمن CPU الفعلي لـPBKDF2 210k**: استنتاج من حد الـ10 مللي في الخطة المجانية، مش قياس. القياس لازم يكون على preview.
4. **هل Pages بيقدّم مجلد `.github`**: GitHub Pages ما بيقدّمهوش (متحقق)، وسلوك Pages مش متأكد منه. اختبار صريح على preview لازم.
5. **اشتراك R2 على حسابه**: توثيق R2 بيقول لازم اشتراك (checkout بوسيلة دفع) حتى للاستخدام المجاني. مش معروف لو موجود.
6. **حد Cloudflare Access المجاني**: العدد الحالي للمستخدمين محتاج مراجعة وقت التنفيذ.
7. **حدود Workers Rate Limiting API حسب الخطة**: مش متحقق لو الـbinding متاح على الخطة المجانية. البديل المضمون هو العدّاد في KV.
8. **مدة الاحتفاظ بـWorkers Logs**: حسب الخطة، تحتاج مراجعة لو هنعتمد عليها في المراقبة.

---

## 11. المصادر (كلها توثيق Cloudflare وGitHub الرسمي، اتقرأت في 14 ديسمبر 2026)

**Pages والحدود والبناء**
- https://developers.cloudflare.com/pages/platform/limits/
- https://developers.cloudflare.com/pages/functions/pricing/
- https://developers.cloudflare.com/pages/configuration/build-configuration/
- https://developers.cloudflare.com/pages/configuration/serving-pages/
- https://developers.cloudflare.com/pages/configuration/headers/
- https://developers.cloudflare.com/pages/configuration/redirects/
- https://developers.cloudflare.com/pages/configuration/rollbacks/
- https://developers.cloudflare.com/pages/configuration/preview-deployments/
- https://developers.cloudflare.com/pages/configuration/custom-domains/
- https://developers.cloudflare.com/pages/functions/bindings/
- https://developers.cloudflare.com/pages/functions/routing/
- https://developers.cloudflare.com/pages/functions/local-development/

**Workers وKV وR2**
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- https://developers.cloudflare.com/workers/observability/logs/workers-logs/
- https://developers.cloudflare.com/kv/platform/pricing/
- https://developers.cloudflare.com/kv/platform/limits/
- https://developers.cloudflare.com/kv/concepts/how-kv-works/
- https://developers.cloudflare.com/r2/pricing/
- https://developers.cloudflare.com/r2/platform/limits/
- https://developers.cloudflare.com/r2/get-started/

**الصلاحيات وDNS وWAF**
- https://developers.cloudflare.com/fundamentals/api/reference/permissions/
- https://developers.cloudflare.com/dns/manage-dns-records/reference/ttl/
- https://developers.cloudflare.com/waf/rate-limiting-rules/
- https://developers.cloudflare.com/waf/rate-limiting-rules/parameters/

**GitHub Pages (الوضع الحالي والرجوع)**
- https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/troubleshooting-custom-domains-and-github-pages

**أدلة من الريبو نفسه**
- `DEPLOYMENT.md`, `COMMERCE.md`, `AGENTS.md` على `main`
- `functions/api/_lib.js`, `functions/api/orders.js`, `functions/api/download.js`, `functions/api/stats.js` على `main`
- `wrangler.toml`, `DEPLOY-PHASE2.md`, `functions/api/_auth.js`, `admin/index.html` على `delivery/phase2-cart-orders-20261214`
