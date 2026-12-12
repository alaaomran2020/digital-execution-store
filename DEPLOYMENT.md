# Deployment

## GitHub Pages
1. Settings → Pages
2. Source: Deploy from a branch
3. Branch: main
4. Folder: / (root)

## Cloudflare Pages
- Framework preset: None
- Build command: none
- Output directory: /
- Functions: picked up automatically from `functions/` (Pages Functions).

## Security rule
Never upload paid ZIP files to this public repository.

---

# تشغيل الطلبات والتحميل (خطوات صاحب المتجر)

الموقع بيتبني تلقائيًا على Cloudflare Pages من نفس الريبو. الدوال في مجلد
`functions/` وCloudflare بتشغلها لوحدها. اللي ناقص هو الربط والإعدادات، وكلها من
لوحة Cloudflare، خطوة واحدة في كل بلوك:

### 1) اربط الريبو
- ادخل dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
- اختار الريبو `alaaomran2020/digital-execution-store` والفرع `main`.
- Framework preset: **None**. Build command: **سيبها فاضية**. Output directory: **`/`**.
- اضغط **Save and Deploy**.
- المتوقع: الموقع يظهر على `*.pages.dev` وكل الصفحات تفتح زي الأصل.

### 2) اعمل مخزن الطلبات (KV)
- من نفس الصفحة: **Settings** → **Functions** → **KV namespace bindings** → **Add binding**.
- Variable name: **`ORDERS`** بالحرف الكبير.
- اختار **Create new namespace** واسمه `ORDERS` (أو أي اسم، المهم الربط اسمه `ORDERS`).
- المتوقع: الربط يظهر في القائمة باسم `ORDERS`.

### 3) كلمة سر المتجر
- **Settings** → **Variables and Secrets** → **Add** → نوعه **Secret**.
- الاسم: **`SELLER_PASSPHRASE`**. القيمة: سلسلة طويلة عشوائية (32 حرف أو أكتر).
- المتوقع: بعد الحفظ، `/admin/` بتفتح، وأي كلمة سر تانية بترجع "كلمة السر غلط".

### 4) مفتاح توقيع روابط التحميل
- نفس المكان: **Add** → **Secret**.
- الاسم: **`DOWNLOAD_SECRET`**. القيمة: سلسلة عشوائية تانية، **مختلفة** عن اللي فوق.
- المتوقع: روابط التحميل تشتغل. لو غيّرت القيمة، كل الروابط القديمة تتقفل.

### 5) تخزين الملفات (R2)
- **R2** → **Create bucket** باسم زي `digital-execution-files`.
- ارجع لـ Pages → **Settings** → **Functions** → **R2 bucket bindings** → **Add**.
- Variable name: **`FILES`**، والـ bucket: اللي عملته.
- بعد كده مفيش رفع يدوي من لوحة Cloudflare: من `/admin/` بتختار ملف الطلب وتضغط
  "ارفع الملف"، والملف بيروح مكانه الصح لوحده.
- المتوقع: بعد الرفع، صفحة العميل بتعرض زر التحميل، والتحميل ينزّل نفس الملف.
  لو الـ bucket مش مربوط، الصفحة بتقول "الملف بيتجهز" والرفع بيرجع رسالة واضحة
  بدل ما ينزّل حاجة فاضية.

### 6) اختبار سريع بعد الربط
- افتح `/products/` → ضيف منتج للسلة → كمّل الطلب → هيوصلك رقم طلب.
- افتح `/admin/` واكتب كلمة السر → هتلاقي الطلب → **اختار ملف الطلب** → **ارفع الملف**.
- اضغط **تأكيد استلام الدفع**: في نفس اللحظة صفحة العميل بتعرض زر التحميل،
  والزر الأخضر **ابعت الطلب على واتساب** بيفتح واتسابك انت بالرسالة جاهزة.
- افتح رابط التحميل: لازم ينزّل الملف. جرّب تفتحه بعد **إلغاء الرابط**: لازم يترفض.
- الرابط الافتراضي بيعيش 72 ساعة، ولو خلص بتضغط **إصدار رابط جديد**.

كل الإعدادات دي مرة واحدة. مفيش مفاتيح دفع ولا خدمات مدفوعة.
