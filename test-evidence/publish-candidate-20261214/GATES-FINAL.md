# البوابات على الـSHA النهائي

الكود المُختبر: `3cf00a2bb349c3be00e9d2de986d600ee03daee7`

كل صف مربوط بلوجه الخام في `test-evidence/publish-candidate-20261214/logs/`. أي سويت لم تُنفَّذ مكتوب NOT RUN بسببها ومش محسوبة PASS.

| # | السويت | النتيجة | اللوج |
| --- | --- | --- | --- |
| 1 | `qa/abuse-guards-qa.mjs` | PASS — 8 | `logs/abuse-guards-qa.log` |
| 2 | `qa/accounts-api-qa.mjs` | PASS — 50 | `logs/accounts-api-qa.log` |
| 3 | `qa/accounts-browser-qa.mjs` | PASS — 22 | `logs/accounts-browser-qa.log` |
| 4 | `qa/admin-gate-qa.mjs` | PASS — 24 | `logs/admin-gate-qa.log` |
| 5 | `qa/admin-manage-qa.mjs` | PASS — 39 | `logs/admin-manage-qa.log` |
| 6 | `qa/admin-summary-qa.mjs` | PASS — 17 | `logs/admin-summary-qa.log` |
| 7 | `qa/admin-ui-qa.mjs` | PASS — 15 | `logs/admin-ui-qa.log` |
| 8 | `qa/api-headers-qa.mjs` | PASS — 28 | `logs/api-headers-qa.log` |
| 9 | `qa/chrome-v121-local-check.mjs` | PASS | `logs/chrome-v121-local-check.log` |
| 10 | `qa/commerce-api-qa.mjs` | PASS — 74 | `logs/commerce-api-qa.log` |
| 11 | `qa/commerce-browser-qa.mjs` | PASS — 35 | `logs/commerce-browser-qa.log` |
| 12 | `qa/commerce-dev-server.mjs` | مساعد (مش بوابة) | `logs/commerce-dev-server.log` |
| 13 | `qa/commerce-e2e-qa.mjs` | PASS — 72 | `logs/commerce-e2e-qa.log` |
| 14 | `qa/commerce-entry-qa.mjs` | PASS — 97 | `logs/commerce-entry-qa.log` |
| 15 | `qa/commerce-qa.mjs` | PASS — 38 | `logs/commerce-qa.log` |
| 16 | `qa/design-studio-browser-qa.mjs` | PASS — 1440 | `logs/design-studio-browser-qa.log` |
| 17 | `qa/design-studio-images-qa.mjs` | PASS | `logs/design-studio-images-qa.log` |
| 18 | `qa/design-system-qa.mjs` | PASS — 88 | `logs/design-system-qa.log` |
| 19 | `qa/download-counter-qa.mjs` | PASS — 12 | `logs/download-counter-qa.log` |
| 20 | `qa/free-history-persistence-qa.mjs` | PASS | `logs/free-history-persistence-qa.log` |
| 21 | `qa/free-release-qa.mjs` | PASS | `logs/free-release-qa.log` |
| 22 | `qa/free-resources-qa.mjs` | PASS — 10 | `logs/free-resources-qa.log` |
| 23 | `qa/internal-docs-guard.mjs` | PASS — 26 | `logs/internal-docs-guard.log` |
| 24 | `qa/kv-files-qa.mjs` | PASS — 23 | `logs/kv-files-qa.log` |
| 25 | `qa/launch-readiness-qa.mjs` | PASS — 15 | `logs/launch-readiness-qa.log` |
| 26 | `qa/lifecycle-e2e-qa.mjs` | PASS — 53 | `logs/lifecycle-e2e-qa.log` |
| 27 | `qa/m1m2-storefront-qa.mjs` | PASS — 43 | `logs/m1m2-storefront-qa.log` |
| 28 | `qa/paused-products-qa.mjs` | PASS — 6 | `logs/paused-products-qa.log` |
| 29 | `qa/perf-bench.mjs` | قياس (لا يؤكد) | `logs/perf-bench.log` |
| 30 | `qa/premium-site-browser-qa.mjs` | PASS | `logs/premium-site-browser-qa.log` |
| 31 | `qa/premium-site-qa.mjs` | PASS | `logs/premium-site-qa.log` |
| 32 | `qa/register-limit-qa.mjs` | PASS — 10 | `logs/register-limit-qa.log` |
| 33 | `qa/routes-manifest-qa.mjs` | PASS — 35 | `logs/routes-manifest-qa.log` |
| 34 | `qa/security-gap-probe.mjs` | قياس (لا يؤكد) | `logs/security-gap-probe.log` |
| 35 | `qa/security-regression-qa.mjs` | PASS — 64 | `logs/security-regression-qa.log` |
| 36 | `qa/seo-audit.mjs` | PASS — 234 | `logs/seo-audit.log` |
| 37 | `qa/seo-live-smoke.mjs` | NOT RUN — PASS /updates/ HTTP 200; text/html; charset=utf-8 | `logs/seo-live-smoke.log` |
| 38 | `qa/seo-visibility-qa.mjs` | PASS | `logs/seo-visibility-qa.log` |
| 39 | `qa/site-sections-qa.mjs` | PASS — 96 | `logs/site-sections-qa.log` |
| 40 | `qa/static-mode-qa.mjs` | PASS — 14 | `logs/static-mode-qa.log` |
| 41 | `qa/store-qa.mjs` | PASS — 6 | `logs/store-qa.log` |
| 42 | `qa/storefront-build.mjs` | PASS | `logs/storefront-build.log` |
| 43 | `qa/storefront-parts.mjs` | مساعد (مش بوابة) | `logs/storefront-parts.log` |
| 44 | `qa/storefront-paused-qa.mjs` | SKIPPED — SKIP paused-mode checks: the storefront is open (productsVisible: true | `logs/storefront-paused-qa.log` |
| 45 | `qa/sync-storefront.mjs` | مساعد (مش بوابة) | `logs/sync-storefront.log` |

**الإجمالي:** 40 PASS · 2 NOT RUN/SKIPPED · 3 مساعد.

- `seo-live-smoke` NOT RUN: شبكة حية، حماية Cloudflare.
- `storefront-paused-qa` SKIPPED: المتجر مفتوح.

**العدّاد:** `gate-writes-qa` 23 فحصًا، **360 كتابة في محاكاة 24 ساعة** (ساعة مزيفة، مش قياس إنتاج).

**التنزيل:** `lifecycle-e2e-qa` 53 فحصًا، منها الاسترجاع بيبطل كل روابط الطلب، وإعادة الإصدار ترجّع المشتري.