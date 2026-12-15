# منظومة القياس — Digital Execution

**التاريخ:** ١٥ ديسمبر ٢٠٢٦
**الفرع:** `work/growth-analytics-20261215` (مبني على `58ea104114350d460602a638b14b05b77c420557`)
**النطاق:** المرحلة السابعة من توجيه المالك.

---

## 1) الحالة قبل هذه المرحلة

- `script.js` كان يبني مظروف الحدث (اسم، وقت، مسار، مصدر، UTM، منتج، مرحلة) ويحفظه في `localStorage` ويضعه في `window.dataLayer` — **داخل متصفح الزائر فقط**.
- لا يوجد أي مستقبِل على السيرفر. يعني: كل حدث يموت مع المتصفح، ولا يمكن جمع «زوار» ولا «مصادر» ولا «نسبة تحويل» لأي فترة.
- تقرير القمع السابق `.github/internal/analytics/funnel-report-2026-09-24.md` سجّل ذلك بنفسه: «Production event persistence/export: NOT YET EVIDENCED»، وخط أساسه = **صفر صفوف إنتاج مؤكدة**.
- الطلبات والإيراد كانا مقيسين بالفعل على السيرفر (`/api/admin/summary`) من حالات الطلب الحقيقية.

**الخلاصة:** نصف المنظومة (المال) كان موجودًا، ونصفها (الحركة) لم يكن موجودًا.

---

## 2) ما تم بناؤه

| الملف | الوظيفة |
|---|---|
| `assets/analytics/measure.js` | طبقة القياس الواحدة في المتصفح: مظروف واحد لكل حدث، قائمة حقول مسموحة، حجب الإيميل وأرقام الموبايل (بالأرقام العربية أيضًا)، بدون كوكيز، احترام DNT/GPC، تجميع الأحداث وإرسالها دفعة واحدة. |
| `data/analytics-config.json` | مفتاح التشغيل. **كل المصارف مقفولة كما هي في هذا الفرع.** |
| `functions/api/track.js` | جامع أول-طرف: يرفض غير الـJSON، وغير نفس الأصل، وأكثر من ٢٠ حدثًا، وأي جسم أكبر من ١٦ كيلوبايت؛ ينقّي كل قيمة مرة تانية على السيرفر؛ يكتب في Analytics Engine لو مربوط، ويرد `204` مع `x-de-track: unconfigured` لو مش مربوط. **لا يكتب في KV إطلاقًا.** |
| `functions/api/admin/metrics.js` | ورقة المؤشرات: كل رقم إما محسوب من طلبات حقيقية أو `unavailable` مع ذكر المدخل الناقص. |
| `functions/api/admin/costs.js` | مدخلات المالك الشهرية (إعلانات، رسوم دفع، تشغيل، تكلفة بضاعة، مرتجعات) — لأن هذه أرقام لا يعرفها السيرفر. |
| `script.js` | يمرّر كل حدث موجود أصلًا إلى الطبقة الجديدة عبر `import()` ديناميكي (لو الملف مش موجود، الصفحة تكمل عادي). |
| `cart/`, `order/`, `delivery/` | أحداث المراحل التي لا توجد إلا في هذه الصفحات. |
| `qa/analytics-qa.mjs` | ٧٤ فحصًا (جامع + ورقة مؤشرات + وحدة المتصفح في عمليات منفصلة). |
| `qa/conversion-qa.mjs` | ١٤ فحصًا في كروم حقيقي على رحلة الطلب كاملة. |

---

## 3) الأحداث ومراحل القمع

| الحدث | مرحلة القمع | يُطلق من | يجيب على |
|---|---|---|---|
| `store_view` | visit | الرئيسية | هل فيه زيارة أصلًا |
| `category_view` / `search` / `catalog_filter` | catalog | `/products/` | هل الزائر بيدوّر |
| `product_view` | product_view | صفحة المنتج | أي منتج بيشد |
| `guide_view` | content | الأدلة | أي محتوى بيجيب حركة |
| `demo_click` | consideration | صفحة المنتج | هل التجربة بتهم |
| `product_whatsapp_click` | conversation | صفحات المنتج والكتالوج | نية شراء حقيقية |
| `add_to_cart` | cart | صفحة المنتج / السلة | بداية مسار السلة |
| `checkout_view` | checkout_start | السلة | بدء الشراء |
| `checkout_submit` | checkout_start | السلة | محاولة إنشاء طلب |
| `order_created` | order_created | السلة | طلب اتسجل فعلًا |
| `order_create_failed` | checkout_start | السلة | أين يفشل الإتمام |
| `order_view` | order_status | صفحة الطلب | متابعة العميل لطلبه |
| `payment_instructions_view` | payment | صفحة الطلب | وصول تعليمات الدفع |
| `whatsapp_handoff_click` | payment | صفحة الطلب | إرسال إثبات التحويل |
| `download_click` | delivery | صفحة الطلب / التحميل | تسليم فعلي |
| `delivery_view` / `delivery_link_rejected` | delivery | صفحة التحميل | صحة روابط التسليم |

**قاعدة صريحة:** `order_created` **ليس** بيعًا. البيع = حالة `paid` أو `delivered` على السيرفر، ولا شيء غيرها.

---

## 4) المؤشرات الستة عشر: المعادلة، المصدر، الحالة

| المؤشر | المعادلة / المصدر | الحالة اليوم |
|---|---|---|
| Visitors | عدد الجلسات الفريدة من جامع الأحداث | **جاهز للقياس، غير مُجمَّع بعد** — يحتاج ربط Analytics Engine (خطوة واحدة) |
| Traffic Sources | `utm_source` / `referrer` لكل جلسة | جاهز للقياس بنفس الشرط |
| Product Views | عدد أحداث `product_view` | جاهز للقياس |
| CTA Clicks | أحداث النقر بأسمائها | جاهز للقياس |
| Checkout Starts | `checkout_view` | جاهز للقياس |
| Orders Created | عدد الطلبات في السيرفر | **مقيس الآن** |
| Paid Orders | طلبات بحالة `paid` أو `delivered` | **مقيس الآن** |
| Successful Deliveries | طلبات بحالة `delivered` + عدّاد التحميل | **مقيس الآن** |
| Conversion Rate | Paid Orders ÷ Unique Visitors × 100 | **غير متاح** — يحتاج الزوار الفريدين |
| Average Order Value | Revenue ÷ Paid Orders | **مقيس الآن** (وبدون مدفوع: `unavailable`) |
| Revenue | مجموع `totals.total` للمدفوع | **مقيس الآن** |
| Refunds | مُدخَل المالك شهريًا (لا توجد حالة «مرتجع» في نموذج الطلب) | **غير متاح** حتى يُسجَّل |
| Advertising Spend | مُدخَل المالك شهريًا | **غير متاح** (الميزانية صفر حاليًا) |
| CAC | Ad Spend ÷ New Paying Customers | **غير متاح** حتى يُسجَّل الإنفاق |
| Gross Profit | Revenue − Refunds − Cost of Goods | **غير متاح** حتى تُسجَّل التكاليف |
| Net Profit | Revenue − Refunds − Payment Fees − Advertising − Operating | **غير متاح** حتى تُسجَّل التكاليف |

**قاعدة الأمان الحسابية:** لو شهر واحد في الفترة بدون سجل تكاليف، كل مجموع تكاليف يبقى `unavailable` — **ولا يُجمع الشهور المسجّلة فقط**، لأن ذلك يعرض ربحًا لم يحدث. هذا مُختبر في `qa/analytics-qa.mjs`.

---

## 5) خطوات التشغيل (كل واحدة قرار مالك، ولا تُنفَّذ من هنا)

### المسار أ — جامع أول-طرف (الأدق، ويجمع كل الأحداث)

1. في Cloudflare Pages → المشروع → Settings → Functions → Bindings: أضف **Analytics Engine** dataset باسم `de_events` واسم المتغير `ANALYTICS`.
2. في `data/analytics-config.json` اجعل `firstParty.enabled = true` (الـ`endpoint` جاهز: `/api/track`).
3. انشر. التحقق: أي حدث في المتصفح يرجّع `204` والهيدر `x-de-track: recorded`، و`/api/admin/metrics` يرجّع `analytics.collectorConfigured: true`.

### المسار ب — GA4 (لو المالك عايز واجهة جاهزة)

1. أنشئ خاصية GA4 واحصل على `G-XXXXXXX`.
2. أضف سكربت GA4 إلى الصفحات (لا يضيفه هذا الكود من نفسه — قرار جمع بيانات يجب أن يكون صريحًا).
3. في `data/analytics-config.json`: `ga4.enabled = true` و`ga4.measurementId = "G-XXXXXXX"`.

### المسار ج — Cloudflare Web Analytics (أخف وأسرع، بلا كوكيز)

1. Cloudflare Dashboard → Web Analytics → أضف `digital-execution.cc` → خُد التوكن.
2. أضف البيكون للصفحات. يعطي زوار ومصادر وCore Web Vitals، لكنه لا يعطي أحداث قمع مخصصة.

**التوصية:** (أ) + (ج). (أ) للأحداث والقمع، (ج) للزيارات وCore Web Vitals، وبدون GA4 ما دام لا حاجة له.

---

## 6) الخصوصية

- **لا كوكيز، ولا بصمة متصفح.** مُعرّف الجلسة في `sessionStorage` ويموت مع التاب.
- **لا بيانات شخصية في أي حدث.** كل قيمة تمر على `clean()`: أي نص فيه بريد أو رقم موبايل (بما فيها الأرقام العربية ٠-٩ والفارسية) **يُحذف بالكامل**، لا يُقنَّع ولا يُقصّ. الفحص مكرر على السيرفر ولا يثق بالمتصفح.
- `navigator.doNotTrack` أو `Global Privacy Control` = إيقاف كل إرسال شبكي، مع الاحتفاظ المحلي فقط.
- المسار (`path`) فقط، بدون query string، حتى لا تتسرب قيم حساسة.

---

## 7) الاختبارات وأدلتها

```
node qa/analytics-qa.mjs    → PASS 74
node qa/conversion-qa.mjs   → PASS 14   (كروم حقيقي)
```
وكل السويتات القائمة لسه خضراء على نفس الفرع: `store-qa` (٧٨ ملف HTML)، `routes-manifest-qa` (٢٢ مسارًا)، `commerce-qa` ٣٨، `commerce-api-qa` ٧٤، `admin-summary-qa` ١٧، `commerce-entry-qa` ٩٧، `abuse-guards-qa` ٨، `accounts-api-qa` ٥٠، `admin-gate-qa` ٢٤، `design-system-qa` ٨٨، `static-mode-qa` ١٤، `paused-products-qa` ٦، `internal-docs-guard` ٢٦.

---

## 8) ما لا تقيسه المنظومة (بصراحة)

1. **الزيارات الآن:** صفر، لأن الجامع غير مربوط. لا يوجد رقم زوار حقيقي اليوم، وأي رقم يُذكر سيكون مُختلقًا.
2. **التحويل الحقيقي الكامل:** يحتاج الربط بين حدث المتصفح والطلب على السيرفر. حاليًا الربط ممكن بالتسلسل الزمني والجلسة، وليس برقم طلب (لأن رقم الطلب لا يُرسل عن قصد لتجنّب ربط معرّفات شخصية بحدث تسويقي).
3. **الربحية:** مستحيلة بدون مدخلات التكاليف، وهذا بالتصميم.
4. **مصادر ما بعد واتساب:** المحادثة نفسها خارج المتجر؛ تُقاس يدويًا بعدد المحادثات التي تحوّلت لطلب.
