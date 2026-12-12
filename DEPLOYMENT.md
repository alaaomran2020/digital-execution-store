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
