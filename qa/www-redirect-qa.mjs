// www.digital-execution.cc → https://digital-execution.cc, decided in
// functions/_middleware.js.
//
// Cloudflare Pages does not apply host rules from _redirects, so the redirect
// lives in a root middleware. These checks keep three promises honest without a
// deployment: the www host is a 301 that keeps path and query, the apex and the
// API are never touched, and _routes.json still routes page requests to the
// middleware (a narrowed include list would silently switch the redirect off).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {onRequest} from '../functions/_middleware.js';

const root = process.cwd();
let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const nextCalled = {value: false};
const context = (url, method = 'GET') => ({
  request: new Request(url, {method}),
  next: async () => {
    nextCalled.value = true;
    return new Response('asset body', {status: 200, headers: {'x-test': 'next'}});
  },
});
const run = async (url, method) => {
  nextCalled.value = false;
  return onRequest(context(url, method));
};

/* ---------- www is a 301 to the same path ---------- */
{
  const response = await run('https://www.digital-execution.cc/');
  eq(response.status, 301, 'www root answers 301');
  eq(response.headers.get('location'), 'https://digital-execution.cc/', 'www root goes to the apex root, with the slash kept');
  eq(nextCalled.value, false, 'www root does not fall through to the asset');
}

/* ---------- the path is preserved ---------- */
for (const route of ['/products/', '/products/restock-desk/', '/guides/', '/products/restock-desk/index.html', '/admin', '/admin/']) {
  const response = await run('https://www.digital-execution.cc' + route);
  eq(response.status, 301, `www${route} answers 301`);
  eq(response.headers.get('location'), 'https://digital-execution.cc' + route, `www${route} keeps its path`);
  eq(nextCalled.value, false, `www${route} does not serve the asset`);
}

/* ---------- the query string is preserved, byte for byte ---------- */
for (const search of ['?utm_source=facebook&utm_medium=post', '?slug=restock-desk', '?a=1&a=2&empty=', '?q=%D8%A7%D9%84%D9%85%D8%AA%D8%AC%D8%B1']) {
  const response = await run('https://www.digital-execution.cc/products/' + search);
  eq(response.headers.get('location'), 'https://digital-execution.cc/products/' + search, `www keeps the query ${search}`);
}

/* ---------- no double slash, no missing slash ---------- */
{
  const root301 = await run('https://www.digital-execution.cc');
  eq(root301.headers.get('location'), 'https://digital-execution.cc/', 'a bare www host (no path) still lands on the apex root with one slash');
  const nested = await run('https://www.digital-execution.cc/products/');
  eq(/^https:\/\/digital-execution\.cc\/[^/]/.test(nested.headers.get('location')), true, 'the path never becomes a double slash');
}

/* ---------- 301 for every method, so nothing answers 200 on www ---------- */
for (const method of ['GET', 'HEAD', 'POST']) {
  const response = await run('https://www.digital-execution.cc/api/track', method);
  eq(response.status, 301, `${method} on www answers 301`);
}

/* ---------- the apex is never redirected (no loop) ---------- */
for (const url of ['https://digital-execution.cc/', 'https://digital-execution.cc/products/', 'https://digital-execution.cc/admin', 'https://digital-execution.cc/api/stats?slug=restock-desk']) {
  const response = await run(url);
  eq(response.status, 200, `${url} passes through`);
  eq(response.headers.get('x-test'), 'next', `${url} is served by the asset, not the redirect`);
  ok(nextCalled.value, `${url} calls context.next()`);
}

/* ---------- other hosts are untouched ---------- */
for (const url of ['https://digital-execution-store.pages.dev/', 'https://abc123.digital-execution-store.pages.dev/', 'https://digital-execution-staging.pages.dev/', 'https://www.example.com/']) {
  const response = await run(url);
  eq(response.status, 200, `${url} passes through`);
}

/* ---------- the redirect itself is a plain 301 with no body ---------- */
{
  const response = await run('https://www.digital-execution.cc/products/');
  eq(response.body, null, 'the 301 carries no body');
  eq(response.headers.get('cache-control'), null, 'the 301 sets no cache-control of its own');
}

/* ---------- _routes.json still sends page requests to the middleware ---------- */
{
  const routes = JSON.parse(fs.readFileSync(path.join(root, '_routes.json'), 'utf8'));
  ok(Array.isArray(routes.include), '_routes.json has an include list');
  ok(routes.include.includes('/*'), '_routes.json includes /* so every page request reaches the root middleware');
  ok(routes.include.includes('/api/*') || routes.include.includes('/*'), '_routes.json still routes the API');
  eq(routes.version, 1, '_routes.json stays version 1');
}

console.log(`www redirect: ${checks} checks passed`);
