# سلسلة الكوميتات وSHA الموحّد

**الفرع:** `delivery/publish-candidate-20261214`
**الكود المُختبر (كل البوابات نُفّذت عليه):** `aba7d57ed9ecb3f0e24ffb4d70a0ed64e6b6d591`

> الفرع بيحمل 643 كوميت فوق `main`، معظمها تاريخ فرع phase3 اللي جاي من جذر مختلف. الجدول تحت بيغطي الكوميتات اللي بنت المرشح فعلاً، من الأقدم للأحدث.

| الكوميت | صاحبه | الوقت | إيه فيه |
| --- | --- | --- | --- |
| `1e3a67a` | Instinct | 21:11 | Security: an order is JSON-only and same-origin, and the gate's account-wide counter is pinned by a test |
| `e564447` | Instinct | 21:14 | Clear the red gates: hero limit 90 with its reason, paused-mode suites skip when the store is open, placeholders are not paths |
| `768075e` | Instinct | 21:16 | feat(store): باكدج إدارة الأعمال الموحّد 499 + إصلاح ملاحظة /tools/ + تصحيح إصدار مكاتب الخدمات إلى 8.2.0 |
| `8bab2e1` | Instinct | 21:19 | merge: تجميع فرعي phase3-admin وbusiness-os-unified في مرشح نشر واحد (حد الهيرو 90 وإصلاحات الأمان من phase3، والمنتج المدموج وإصلاح /tools/ من فرعي) |
| `51ea195` | Instinct | 21:22 | Record the 43-file gate table, the hero-limit comparison, the rollback commands and the open IP finding |
| `b374253` | Instinct Agent | 21:23 | Merge remote-tracking branch 'origin/delivery/phase3-admin-20261214' into delivery/publish-candidate-20261214 |
| `3c9872a` | instinct | 21:29 | qa: حدّث العدد المتوقع لسويت commerce-entry إلى 97 (17 منتجًا) + لوجات 43 ملفًا على فرع التجميع |
| `997f36e` | instinct | 21:29 | docs: تقرير التجميع العربي بثمانية أقسام لمرشح النشر |
| `ad45624` | Digital Execution | 21:45 | feat(deploy): _routes.json so static pages never invoke a Function |
| `7629c77` | instinct | 21:47 | qa: دورة تجارة كاملة (37 فحصًا) + لوجات المتصفح بعد تثبيت playwright + استعراض رجوع حقيقي |
| `d266fbb` | instinct | 21:52 | evidence: جدول 45 ملفًا على 7629c77 مع أرقام كل بوابة |
| `d8fdbc4` | instinct | 22:02 | security: بوابة البائع تكتب مرة واحدة لكل محاولة فاشلة، صفر كتابة بعد القفل، وقفل متصاعد يحدّ الكتابة اليومية إلى 840 |
| `d505519` | instinct | 22:03 | qa: دورة التجارة بقت 49 فحصًا مع حالات الفشل وإعادة المحاولة (تأكيد مكرر، رابط منتهي، استرجاع، منتج موقوف) |
| `aba7d57` | instinct | 22:08 | security: بوابة البائع من phase3 @cc51854 كما هي (سجل واحد rladm، نافذة حسابية يومية، قفل متصاعد) وسويت واحدة بـ23 فحصًا — حسم التعارض لصالح تنفيذ phase3 |

## ليه رقم واحد وخلاص

- كل تقرير بيقول `aba7d57ed9ecb3f0e24ffb4d70a0ed64e6b6d591` هو الكود اللي البوابات اشتغلت عليه.
- الكوميت اللي فوقه بيضيف ملفات `test-evidence/` بس (لوجات وجداول)، وأي حد يقدر يتأكد بـ `git diff --stat aba7d57ed9ecb3f0e24ffb4d70a0ed64e6b6d591..HEAD` إنه مفيش كود اتغير.
- كوميت `ad45624` (`_routes.json` + `routes-manifest-qa`) مش مني: صاحبه `Digital Execution`، ودخل المرشح بعد ما اتأكدت إن بواباته خضراء.
- تعديلات العدّاد: `d8fdbc4` (نسختي) اتلغت بالكامل واستُبدلت بـ `aba7d57ed9ecb3f0e24ffb4d70a0ed64e6b6d591` اللي جواه تنفيذ phase3 `cc51854` كما هو.
