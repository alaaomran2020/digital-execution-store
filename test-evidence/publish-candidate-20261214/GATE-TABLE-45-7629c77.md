# جدول البوابات الكامل على SHA `7629c77`

45 ملفًا في `qa/`. 41 بوابة نُفذت، 3 مساعدات، وواحد مسبار قياس. كل ما يمكن تشغيله يمر؛ الملف الوحيد الذي يخرج بغير صفر هو `seo-live-smoke` بسبب حماية Cloudflare على الموقع المنشور.

| # | الملف | النتيجة | ملاحظة |
| --- | --- | --- | --- |
| 1 | `qa/abuse-guards-qa.mjs` | مرّ | — |
| 2 | `qa/accounts-api-qa.mjs` | مرّ | — |
| 3 | `qa/accounts-browser-qa.mjs` | مرّ | — |
| 4 | `qa/admin-gate-qa.mjs` | مرّ | — |
| 5 | `qa/admin-manage-qa.mjs` | مرّ | — |
| 6 | `qa/admin-summary-qa.mjs` | مرّ | — |
| 7 | `qa/admin-ui-qa.mjs` | مرّ | — |
| 8 | `qa/api-headers-qa.mjs` | مرّ | — |
| 9 | `qa/chrome-v121-local-check.mjs` | مرّ | كشف/تصدير فعلي: xlsx 5359 بايت، pdf 61660 بايت، json 813 بايت |
| 10 | `qa/commerce-api-qa.mjs` | مرّ | — |
| 11 | `qa/commerce-browser-qa.mjs` | مرّ | — |
| 12 | `qa/commerce-dev-server.mjs` | مساعد | مساعد: سيرفر Pages المحلي؛ شغّلته يدويًا على 4173 |
| 13 | `qa/commerce-e2e-qa.mjs` | مرّ | — |
| 14 | `qa/commerce-entry-qa.mjs` | مرّ | 97 فحصًا مع 17 منتجًا (كان 89 مع 16) |
| 15 | `qa/commerce-qa.mjs` | مرّ | — |
| 16 | `qa/design-studio-browser-qa.mjs` | مرّ | شغّلته يدويًا مع سيرفر على 4173 |
| 17 | `qa/design-studio-images-qa.mjs` | مرّ | — |
| 18 | `qa/design-system-qa.mjs` | مرّ | — |
| 19 | `qa/download-counter-qa.mjs` | مرّ | — |
| 20 | `qa/free-history-persistence-qa.mjs` | مرّ | — |
| 21 | `qa/free-release-qa.mjs` | مرّ | — |
| 22 | `qa/free-resources-qa.mjs` | مرّ | — |
| 23 | `qa/internal-docs-guard.mjs` | مرّ | — |
| 24 | `qa/kv-files-qa.mjs` | مرّ | — |
| 25 | `qa/launch-readiness-qa.mjs` | مرّ | 33 فحصًا؛ 18 من 20 بندًا مُثبتة محليًا، 2 تحتاج نشرًا (14 Access، 20 KV/R2 بارد) |
| 26 | `qa/lifecycle-e2e-qa.mjs` | مرّ | دورة كاملة: تسجيل → سلة → طلب → منع تنزيل قبل الدفع → تأكيد بائع → تنزيل → 5 تنزيلات → عدّاد → طلباتي |
| 27 | `qa/m1m2-storefront-qa.mjs` | مرّ | — |
| 28 | `qa/paused-products-qa.mjs` | مرّ | — |
| 29 | `qa/perf-bench.mjs` | مرّ | قياس أداء: 65 من 1000 عملية KV عند 50 طلبًا (935 متاحة) |
| 30 | `qa/premium-site-browser-qa.mjs` | مرّ | شغّلته يدويًا مع سيرفر على 4173 |
| 31 | `qa/premium-site-qa.mjs` | مرّ | — |
| 32 | `qa/register-limit-qa.mjs` | مرّ | — |
| 33 | `qa/routes-manifest-qa.mjs` | مرّ | 35 فحصًا: 19 مسارًا، ولا ملف ثابت يستدعي Function |
| 34 | `qa/security-gap-probe.mjs` | مرّ | مسبار قياس يطبع الحالة ولا يؤكد شيئًا |
| 35 | `qa/security-regression-qa.mjs` | مرّ | — |
| 36 | `qa/seo-audit.mjs` | مرّ | 234 فحصًا على 19 صفحة |
| 37 | `qa/seo-live-smoke.mjs` | لم يمر | فحص شبكة حي على الموقع المنشور؛ رفضه حماية Cloudflare. لا علاقة له بالمرشح |
| 38 | `qa/seo-visibility-qa.mjs` | مرّ | — |
| 39 | `qa/site-sections-qa.mjs` | مرّ | — |
| 40 | `qa/static-mode-qa.mjs` | مرّ | — |
| 41 | `qa/store-qa.mjs` | مرّ | 17 مدخلًا في السجل، 78 ملف HTML |
| 42 | `qa/storefront-build.mjs` | مرّ | انحراف 0 ملف |
| 43 | `qa/storefront-parts.mjs` | مساعد | مساعد: أجزاء الواجهة المشتركة |
| 44 | `qa/storefront-paused-qa.mjs` | تخطّى | SKIP: السويت تعمل فقط والمنتجات مخفية، والمتجر مفتوح |
| 45 | `qa/sync-storefront.mjs` | مساعد | انحراف 0 ملف |

**الإجمالي:** 40 مرّ · 1 تخطّى · 3 مساعد · 1 لم يمر (seo-live-smoke، سبب خارجي).

**حدود الدليل:** playwright نُصّب كباكدج فقط (1.66.0) والمتصفح هو كروم النظام `/usr/bin/google-chrome` عبر `CHROMIUM_PATH`، لا كروميوم playwright.
