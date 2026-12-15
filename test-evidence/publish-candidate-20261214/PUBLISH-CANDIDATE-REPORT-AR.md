# تقرير التجميع النهائي: مرشح النشر

**التاريخ:** 14 ديسمبر 2026
**الفرع:** `delivery/publish-candidate-20261214`
**المستودع:** `alaaomran2020/digital-execution-store`

> لا دمج على `main`، ولا نشر، ولا تعديل على الموقع الحي. كل ما هنا على فرع فقط.

---

## 1. حالة `origin/main` قبل الدمج (الدليل الخام)

`origin/main` عند `a072ca60d02a97e3fbb2f6dbd5b141774b2885d6`. شُغّل `qa/store-qa.mjs` كما هو، بدون أي تعديل:

```
Store QA failed:
 - restock-desk: product hero carries 83 words
 - freelancer-business-os: 77 words
 - social-seller-ecommerce-os: 78 words
 - professional-services-office-os: 82 words
 - utility-billing-system: 78 words
 - inventory-system: 74 words
 - sales-invoicing-system: 69 words
 - expenses-profit-system: 67 words
 - wholesale-accounts-system: 72 words
 - business-excel-bundle: 73 words
EXIT=1
```

الحد على `main` هو 60 كلمة (`qa/store-qa.mjs:107`). عشرة منتجات من 16 تتجاوزه، وأقلها 67 كلمة. أي أن `main` نفسه لا يجتاز بوابته. اللوج الخام: `test-evidence/publish-candidate-20261214/main-before-storeqa.log`.

---

## 2. نتيجة فرع التجميع بعد الدمج

| البوابة | النتيجة |
| --- | --- |
| `store-qa` | PASS — 17 مدخلًا في السجل، 78 ملف HTML |
| `storefront-build` | انحراف 0 ملف |
| `launch-readiness-qa` | PASS — 33 فحصًا، 18 من 20 بندًا مُثبتة محليًا، 2 تحتاج نشرًا حقيقيًا (14: Cloudflare Access، 20: زمن KV/R2 البارد) |
| `security-regression-qa` | PASS 64 |
| `abuse-guards-qa` | PASS 8 |
| `kv-files-qa` | PASS 23 |
| `admin-gate-qa` | PASS 24 |
| `api-headers-qa` | PASS 28 |
| `download-counter-qa` | PASS 12 |
| `commerce-api-qa` | PASS 74 |
| `commerce-e2e-qa` | PASS 72 |

**ملاحظة صريحة:** أول تشغيل لـ`launch-readiness` على فرع التجميع فشل. السبب ليس عيبًا في الكود: السويت تحمل رقمًا ثابتًا متوقعًا لسويت `commerce-entry` (89 فحصًا)، والسجل صار 17 منتجًا بعد إضافة المنتج المدموج، فصارت 97 فحصًا كلها ناجحة. الرقم القديم كان يقارن 97 بـ89 فيفشل التأكيد. صُحح الرقم إلى 97 مع تعليق يوضح أنه يتبع عدد المنتجات (كل منتج +8 فحوص)، وأُعيد التشغيل فمرّ. التغيير في ملف اختبار فقط، ومسجّل في كوميت مستقل حتى يُراجع.

كذلك على `main` كان `store-qa` يعطي SKIP لحارس سعر البيع لأن `operations/sales-system.md` غير موجود؛ على فرع التجميع الملف موجود فصار الحارس يعمل ويمرّ.

---

## 3. الـ43 ملفًا في `qa/` على فرع التجميع

40 بوابة نُفذت، و3 مساعدات تستوردها السويتات وليست بوابات. اللوج الخام: `test-evidence/publish-candidate-20261214/all-43-merge.log`.

| # | الملف | النتيجة | السبب إن لم يمر |
| --- | --- | --- | --- |
| 1 | `qa/abuse-guards-qa.mjs` | مرّ | — |
| 2 | `qa/accounts-api-qa.mjs` | مرّ | — |
| 3 | `qa/accounts-browser-qa.mjs` | مرّ | — |
| 4 | `qa/admin-gate-qa.mjs` | مرّ | — |
| 5 | `qa/admin-manage-qa.mjs` | مرّ | — |
| 6 | `qa/admin-summary-qa.mjs` | مرّ | — |
| 7 | `qa/admin-ui-qa.mjs` | مرّ | — |
| 8 | `qa/api-headers-qa.mjs` | مرّ | — |
| 9 | `qa/chrome-v121-local-check.mjs` | لم يمر | لا يعمل في هذه البيئة: يستورد playwright غير المثبت (ERR_MODULE_NOT_FOUND) |
| 10 | `qa/commerce-api-qa.mjs` | مرّ | — |
| 11 | `qa/commerce-browser-qa.mjs` | مرّ | — |
| 12 | `qa/commerce-dev-server.mjs` | لم يمر | مساعد: سيرفر Pages المحلي الذي تُثبته السويتات. ليس بوابة، ويخرج 1 لأنه ينتظر منفذًا |
| 13 | `qa/commerce-e2e-qa.mjs` | مرّ | — |
| 14 | `qa/commerce-entry-qa.mjs` | مرّ | — |
| 15 | `qa/commerce-qa.mjs` | مرّ | — |
| 16 | `qa/design-studio-browser-qa.mjs` | لم يمر | لا يعمل في هذه البيئة: يستورد playwright غير المثبت (ERR_MODULE_NOT_FOUND) |
| 17 | `qa/design-studio-images-qa.mjs` | مرّ | — |
| 18 | `qa/design-system-qa.mjs` | مرّ | — |
| 19 | `qa/download-counter-qa.mjs` | مرّ | — |
| 20 | `qa/free-history-persistence-qa.mjs` | مرّ | — |
| 21 | `qa/free-release-qa.mjs` | مرّ | — |
| 22 | `qa/free-resources-qa.mjs` | مرّ | — |
| 23 | `qa/internal-docs-guard.mjs` | مرّ | — |
| 24 | `qa/kv-files-qa.mjs` | مرّ | — |
| 25 | `qa/launch-readiness-qa.mjs` | لم يمر | فشل بسبب رقم متوقع قديم (89) لسويت commerce-entry بعد إضافة المنتج الجديد (97). صُحح الرقم وأُعيد التشغيل: PASS 33 فحصًا، 18 من 20 بندًا |
| 26 | `qa/m1m2-storefront-qa.mjs` | مرّ | — |
| 27 | `qa/paused-products-qa.mjs` | مرّ | — |
| 28 | `qa/perf-bench.mjs` | مرّ/قياس | قياس أداء لا تأكيد: GET /api/admin/products استهلك 65 من 1000 عملية KV عند 50 طلبًا |
| 29 | `qa/premium-site-browser-qa.mjs` | لم يمر | لا يعمل في هذه البيئة: يستورد playwright غير المثبت (ERR_MODULE_NOT_FOUND) |
| 30 | `qa/premium-site-qa.mjs` | مرّ | — |
| 31 | `qa/register-limit-qa.mjs` | مرّ | — |
| 32 | `qa/security-gap-probe.mjs` | مرّ/قياس | مسبار قياس يطبع الحالة ولا يؤكد شيئًا (asserts nothing) |
| 33 | `qa/security-regression-qa.mjs` | مرّ | — |
| 34 | `qa/seo-audit.mjs` | مرّ | — |
| 35 | `qa/seo-live-smoke.mjs` | لم يمر | فحص شبكة حي على الموقع المنشور؛ رد Host بحماية Cloudflare. لا علاقة له بالدمج |
| 36 | `qa/seo-visibility-qa.mjs` | مرّ | — |
| 37 | `qa/site-sections-qa.mjs` | مرّ | — |
| 38 | `qa/static-mode-qa.mjs` | مرّ | — |
| 39 | `qa/store-qa.mjs` | مرّ | — |
| 40 | `qa/storefront-build.mjs` | مرّ | — |
| 41 | `qa/storefront-parts.mjs` | مرّ/قياس | مساعد: أجزاء الواجهة المشتركة. لا يطبع نتيجة ولا يؤكد شيئًا |
| 42 | `qa/storefront-paused-qa.mjs` | مرّ/قياس | SKIP: السويت تعمل فقط عندما تكون المنتجات مخفية، والمتجر الآن مفتوح |
| 43 | `qa/sync-storefront.mjs` | مرّ/قياس | أداة توليد: تكتب الواجهة من السجل. انحراف 0 |

**الخلاصة:** كل ما يمكن تشغيله هنا يمر. أربعة ملفات تخرج بدون صفر، ولا واحد منها فحص فاشل: ثلاثة لا تجد `playwright` في هذه البيئة، و`seo-live-smoke` يوقفه حماية Cloudflare على الموقع المنشور، و`launch-readiness` كان رقمه المتوقع قديمًا وقد صُحح.

---

## 4. الفرق بين الفروع

| الفرع | ما فيه | علاقته بمرشح النشر |
| --- | --- | --- |
| `main` | الحالة الحية، حد الهيرو 60، عشرة منتجات تتجاوزه | نقطة البداية |
| `delivery/phase3-admin-20261214` | إصلاحات الأمان (JSON-only، same-origin، عدّاد الحساب، KV-files)، حد الهيرو 90، بوابات admin، ROLLBACK وSECURITY-FINDINGS | دخل بالكامل في المرشح |
| `delivery/business-os-unified-20261214` | المنتج المدموج (499 جنيه، v1.0.0)، إصلاح ملاحظة `/tools/`، خدمات 8.2.0، 4 صور معاينة، كارت السوشيال | دخل بالكامل في المرشح |
| `delivery/publish-candidate-20261214` | دمج الاثنين فوق `main` + دمج `51ea1955` | هذا هو المرشح |

**التعارضات:** 32 ملفًا تعارضت عند الدمج. `data/products.json` و`tools/index.html` أُخذا من فرعنا (لأنهما يحملان المنتج المدموج وإصلاح الملاحظة)، والباقي أُخذ من phase3 لأنه يحمل إصلاحات الأمان وحد 90.

**فرق مهم عن `main`:** المنتج المدموج `business-os-unified` صفحة جديدة كاملة، فتزيد عدد صفحات الفحص: `seo-audit` من 219 إلى 234 فحصًا، و`commerce-entry` من 89 إلى 97، و`store-qa` من 16 إلى 17 مدخلًا. كلها تمر.

---

## 5. حد الهيرو 60 مقابل 90

محسوم بأمرك، ولم يُعَد. الدليل محفوظ في `test-evidence/phase3-gate-table-20261214/hero-limit-60-vs-90.log`: على حد 60 يسقط 11 منتجًا (العشرة القديمة + المنتج المدموج عند 75 كلمة)؛ على حد 90 يسقط صفر؛ وحقن 28 كلمة حشو في صفحة `restock-desk` رفعها إلى 103 كلمة فالتقطها الفحص. أي أن 90 سقف لا مقياس جودة، والفحص ما زال يمسك التضخيم الحقيقي.

---

## 6. الـSHA النهائي

`3c9872a6b95e50c37441883c750ed4473334c67a

هذا كوميت الحالة النهائية للكود على الفرع (دمج `51ea1955` + تصحيح رقم السويت + اللوجات). تقريرك هذا في كوميت تالٍ عليه، وHEAD الفرع بعده.`

---

## 7. الأمان والوظائف بعد الدمج

- `security-regression-qa` 64/64: الهيدرات على 24 زوج مسار API، و429 على 14 زوج admin بعد عشر محاولات، وتنزيل مدفوع يصمد أمام عدّاد مرفوض.
- `abuse-guards-qa` 8/8: `POST /api/orders` يرفض غير JSON بـ415 وغير same-origin بـ403، وعدّاد بوابة البائع على مستوى الحساب يصمد حتى عندما يضع المتصل هيدر عنوانه الخاص.
- `grep -rn "sellerGate(" functions/api/admin/` = 0 استدعاء مباشر (التعريف والاستخدام داخل `_lib.js` فقط).
- **الثغرة المسجّلة باقية عن قصد:** `functions/api/_lib.js:141` يقرأ `cf-connecting-ip`/`x-forwarded-for` لبناء مفتاح العدّاد (`client:…` + `all`). لا نصلحها بترقيع يقرأ IP بشكل مختلف، لأن ذلك يقفل البائع الحقيقي خارج لوحته. الحماية الفعلية ليست معتمدة على IP: حدود الدخول على مستوى الحساب بالبريد (`tooManyAttempts(env,'login',email,8,900)` في `functions/api/auth/login.js:14`)، وحدود admin على مستوى الحساب والخدمة (`ADMIN_LIMIT_CLIENT=10`, `ADMIN_LIMIT_ALL=60`). تفاصيلها في `SECURITY-FINDINGS.md`.

---

## 8. خطة الرجوع

الوضع الحالي: `main` لم يتحرك، ولا شيء منشور. فالرجوع الآن لا شيء. الأوامر في `ROLLBACK.md` للحالة التي يُدمج فيها المرشح على `main` ثم يجب التراجع:

```
git fetch origin main
git log --oneline -5 origin/main
git tag backup/pre-merge-$(date +%Y%m%d-%H%M) origin/main
git checkout main && git pull --ff-only
git revert -m 1 <merge-commit-sha>
git push origin main
```

وفي أسوأ حالة (استحالة revert): `git reset --hard backup/pre-merge-…` ثم `git push --force-with-lease origin main`. الرجوع لكل إصلاح على حدة مسجّل في نفس الملف بجدول.
