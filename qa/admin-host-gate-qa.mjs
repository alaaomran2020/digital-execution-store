// The seller's surface answers on the canonical apex only.
//
// Live proof before this fix: https://digital-execution.cc/api/admin/summary
// returned 302 to Cloudflare Access, while the same path on
// https://digital-execution-store.pages.dev returned 401 from our own code and
// /admin/ returned 200 there. Access is attached to the apex, so on the
// *.pages.dev hostname the only gate was the seller passphrase: a panel anyone
// could reach and a login anyone could hammer.
//
// This suite calls functions/_middleware.js the way Pages does, with a Host and a
// deployment branch, and holds the rule to what it claims:
//   - the apex is served (Access and the passphrase are in front of it there);
//   - every other host is answered with a bare 404 on /admin and /api/admin,
//     including the project's own pages.dev hostname, which serves production;
//   - a preview deployment keeps its panel, because that is where the QA journey
//     runs and it binds its own KV;
//   - buyer traffic (/api/orders, /api/download, pages) is untouched on any host;
//   - the 404 says nothing about what is behind it;
//   - www still gets its 301 with the path and the query preserved.
import assert from 'node:assert/strict';
import {onRequest} from '../functions/_middleware.js';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok ${String(checks).padStart(3)} ${message}`); };

const call = async (path, host, env = {}) => {
  let passedThrough = false;
  const context = {
    request: new Request(`https://${host}${path}`),
    env,
    next: async () => { passedThrough = true; return new Response('page', {status: 200}); },
  };
  const response = await onRequest(context);
  return {response, passedThrough};
};

const PROD = {CF_PAGES_BRANCH: 'production'};
const PREVIEW = {CF_PAGES_BRANCH: 'fix/hardening-sales-reliability-20261216'};

/* ---------- the apex is the one place the panel lives ---------- */
for (const path of ['/admin', '/admin/', '/admin/index.html', '/api/admin/summary', '/api/admin/confirm']) {
  const {response, passedThrough} = await call(path, 'digital-execution.cc', PROD);
  ok(passedThrough, `the apex serves ${path} to the handler behind Access`);
  eq(response.status, 200, `the apex does not intercept ${path}`);
}

/* ---------- production on any other hostname is refused, quietly ---------- */
for (const host of ['digital-execution-store.pages.dev', 'abe626cb.digital-execution-store.pages.dev', 'example.com']) {
  for (const path of ['/admin', '/admin/', '/admin/panel.js', '/api/admin/summary', '/api/admin/confirm', '/api/admin/export']) {
    const {response, passedThrough} = await call(path, host, PROD);
    eq(response.status, 404, `${host}${path} is answered 404 on the production deployment`);
    ok(!passedThrough, `${host}${path} never reaches the handler`);
  }
}

/* ---------- and the 404 says nothing ---------- */
const {response: hidden} = await call('/api/admin/summary', 'digital-execution-store.pages.dev', PROD);
const text = await hidden.text();
eq(text, 'Not Found', 'the body is the same two words any missing path returns');
eq(hidden.headers.get('cache-control'), 'no-store', 'the answer is not cached');
eq(hidden.headers.get('x-robots-tag'), 'noindex', 'the answer is not indexed');
for (const leak of ['admin', 'passphrase', 'unauthorised', 'unauthorized', 'cloudflare', 'access']) {
  ok(!text.toLowerCase().includes(leak), `the body does not mention "${leak}"`);
}

/* ---------- a preview deployment keeps its panel ---------- */
const preview = await call('/admin/', '58737062.digital-execution-store.pages.dev', PREVIEW);
ok(preview.passedThrough, 'a preview deployment still serves its panel (the QA journey runs there)');
eq(preview.response.status, 200, 'the preview panel is not intercepted');
const previewApi = await call('/api/admin/confirm', '58737062.digital-execution-store.pages.dev', PREVIEW);
ok(previewApi.passedThrough, 'a preview deployment still reaches its admin API');
/* The branch named production is the production deployment, whatever the host. */
const productionNamed = await call('/admin/', 'digital-execution-store.pages.dev', {CF_PAGES_BRANCH: 'production'});
eq(productionNamed.response.status, 404, 'the production branch is refused even on a pages.dev host');

/* ---------- buyer traffic is untouched on every host ---------- */
for (const host of ['digital-execution.cc', 'digital-execution-store.pages.dev', 'example.com']) {
  for (const path of ['/', '/products/', '/cart/', '/order/', '/api/orders', '/api/download', '/api/track', '/api/auth/me']) {
    const {passedThrough} = await call(path, host, PROD);
    ok(passedThrough, `${host}${path} is not intercepted`);
  }
}
/* Paths that merely start with the same letters are not the admin surface. */
for (const path of ['/administrator', '/api/administrative', '/adminx']) {
  const {passedThrough} = await call(path, 'digital-execution-store.pages.dev', PROD);
  ok(passedThrough, `${path} is not treated as /admin`);
}

/* ---------- www still redirects, path and query intact ---------- */
const www = await call('/products/restock-desk/?utm_source=x&a=1', 'www.digital-execution.cc', PROD);
eq(www.response.status, 301, 'www answers 301');
eq(www.response.headers.get('location'), 'https://digital-execution.cc/products/restock-desk/?utm_source=x&a=1', 'the path and the query string are preserved');
ok(!www.passedThrough, 'the redirect does not fall through to the handler');
const wwwRoot = await call('/', 'www.digital-execution.cc', PROD);
eq(wwwRoot.response.headers.get('location'), 'https://digital-execution.cc/', 'the homepage redirect keeps the root slash');

console.log(`PASS ${checks} admin host-gate checks: the panel and the admin API answer on the apex only, every pages.dev hostname is a bare 404 on the production deployment, a preview deployment keeps its own panel, buyer traffic is untouched, and www still redirects with its path and query`);
