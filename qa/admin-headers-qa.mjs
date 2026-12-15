// SEC-02 regression: the panel is served with a real security-header set, and the
// page still works under it.
//
// Two halves, because a header that breaks the panel is not a fix:
//   1. the rules in _headers are the ones we mean (parsed and checked directive by
//      directive), and the local server sends them;
//   2. a browser loads the panel under that exact policy, logs in, renders orders,
//      and reports no violation and no console error.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 1. the rules themselves ---------- */
const parseHeaders = (text) => {
  const rules = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { rules.push({pattern: line.trim(), headers: {}}); continue; }
    const [name, ...rest] = line.trim().split(':');
    if (!name || !rest.length || !rules.length) continue;
    rules[rules.length - 1].headers[name.trim().toLowerCase()] = rest.join(':').trim();
  }
  return rules;
};
const patternToRegExp = (pattern) => new RegExp('^' + pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
const rules = parseHeaders(fs.readFileSync(path.join(process.cwd(), '_headers'), 'utf8'));
const resolved = (pathname) => {
  const out = {};
  for (const rule of rules) if (patternToRegExp(rule.pattern).test(pathname)) Object.assign(out, rule.headers);
  return out;
};

for (const page of ['/admin/', '/admin/index.html', '/admin']) {
  const headers = resolved(page);
  ok(Boolean(headers['content-security-policy']), `${page}: a Content-Security-Policy is set`);
  const directives = Object.fromEntries(headers['content-security-policy'].split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const [name, ...values] = part.split(/\s+/);
    return [name, values];
  }));
  eq(directives['default-src']?.join(' '), "'none'", `${page}: default-src is 'none'`);
  eq(directives['script-src']?.join(' '), "'self'", `${page}: script-src is 'self' only (no unsafe-inline, no nonce needed)`);
  eq(directives['object-src']?.join(' '), "'none'", `${page}: object-src is 'none'`);
  eq(directives['base-uri']?.join(' '), "'none'", `${page}: base-uri is 'none'`);
  eq(directives['form-action']?.join(' '), "'self'", `${page}: form-action is 'self'`);
  eq(directives['frame-ancestors']?.join(' '), "'none'", `${page}: frame-ancestors is 'none'`);
  eq(headers['x-frame-options'], 'DENY', `${page}: X-Frame-Options is DENY`);
  eq(headers['x-content-type-options'], 'nosniff', `${page}: X-Content-Type-Options is nosniff`);
  ok(Boolean(headers['referrer-policy']), `${page}: a Referrer-Policy is set`);
  eq(headers['cache-control'], 'no-store', `${page}: Cache-Control is no-store`);
  ok(Boolean(headers['permissions-policy']), `${page}: a Permissions-Policy is set`);
}
/* The base /* rule applies to every page, by design (it is the site's CSP). What
   must not leak onto a product page is the panel's stricter set: a page a buyer
   reads has to stay cacheable and has to keep the analytics origin and the
   measuring referrer policy. */
const productPage = resolved('/products/restock-desk/');
ok(!productPage['cache-control'], 'a product page stays cacheable (the panel’s no-store rule does not reach it)');
ok(productPage['referrer-policy'] !== 'no-referrer', 'a product page keeps the measuring referrer policy, not the panel’s no-referrer');
ok(String(productPage['content-security-policy'] || '').includes('cloudflareinsights.com'), 'a product page keeps the analytics origin in its CSP');
ok(!String(productPage['content-security-policy'] || '').includes("script-src 'self';"), 'a product page does not get the panel’s script-src-only policy');

/* ---------- 2. the local server sends them, and the panel works under them ---------- */
const PASS = 'headers-pass';
const PORT = 7800 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'headers-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'منى عبد الرحمن', phone: '01000000001', email: 'mona@example.com'}})});

const page = await fetch(`${BASE}/admin/`);
eq(page.status, 200, 'the panel page is served');
eq(page.headers.get('x-frame-options'), 'DENY', 'the served page carries X-Frame-Options');
eq(page.headers.get('cache-control'), 'no-store', 'the served page is not cacheable');
ok((page.headers.get('content-security-policy') || '').includes("script-src 'self'"), 'the served page carries the policy');
const html = await page.text();
ok(!html.includes('<style'), 'the page has no inline style block (it links /admin/panel.css)');
ok(!/<script(?![^>]*\bsrc=)/.test(html), 'the page has no inline script');
eq((await fetch(`${BASE}/admin/panel.js`)).status, 200, 'the panel script is served from its own file');
eq((await fetch(`${BASE}/admin/panel.css`)).status, 200, 'the panel stylesheet is served from its own file');

const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=/tmp/admhdr-${Date.now()}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
// Without this the suite waited on a socket that was never opened and hung for ever
// instead of failing: the same guard qa/csp-qa.mjs already had.
if (!wsUrl) { chrome.kill('SIGKILL'); server.close(); throw new Error('chrome did not start'); }
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params?.exceptionDetails?.exception?.description || 'exception');
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(String(msg.params.args?.[0]?.value ?? ''));
  if (msg.id && pending.has(msg.id)) { const {resolve, reject} = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, {resolve, reject}); ws.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})})); });
const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
const call = (m, p) => send(m, p, sessionId);
await call('Page.enable');
await call('Runtime.enable');
await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 900, deviceScaleFactor: 2, mobile: true});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};

await call('Page.navigate', {url: `${BASE}/admin/`});
await sleep(1600);
await ev(`window.__csp=[];document.addEventListener('securitypolicyviolation',(e)=>window.__csp.push(e.violatedDirective));true`);
eq(await ev('window.__csp.length'), 0, 'loading the page under the policy raises no violation');
eq(await ev(`getComputedStyle(document.querySelector('.admin-head')).position`), 'sticky', 'the panel stylesheet is applied (the phone layout is in effect)');

await ev(`document.getElementById('pass').value='${PASS}';document.getElementById('gateForm').requestSubmit()`);
await sleep(2500);
eq(await ev(`!document.getElementById('panel').hidden`), true, 'the seller still gets in under the policy');
ok((await ev(`document.getElementById('orders').textContent`)).includes('منى عبد الرحمن'), 'orders render under the policy');
ok((await ev(`document.getElementById('summaryCards').textContent`)).includes('إجمالي الطلبات'), 'the stat cards render under the policy');
eq(await ev('window.__csp.length'), 0, 'using the panel raises no violation');
eq(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.slice(0, 2).join(' | '));

// the API keeps its own headers (it is behind the Functions middleware, not _headers)
const api = await fetch(`${BASE}/api/auth/me`);
eq(api.status, 401, 'the API answers 401 without a session');
ok((api.headers.get('content-security-policy') || '').includes("default-src 'none'"), 'the API still sets its own policy');
eq(api.headers.get('cache-control'), 'no-store', 'the API is still not cacheable');

console.log(`PASS ${checks} admin header checks: the _headers rules ask for a strict policy on /admin (script-src 'self', no unsafe-inline), the page and its script are served no-store, and a browser loads, logs in and renders the panel with zero CSP violations`);
ws.close();
chrome.kill('SIGKILL');
server.close();
