// SEC-01 regression: a value a buyer typed can never become markup in the panel.
//
// Two walls, both tested here:
//   1. the panel escapes every value it renders (admin/panel.js, one esc()).
//   2. the page runs under a Content-Security-Policy that refuses inline script and
//      inline event handlers, so even a value that slipped through cannot execute.
//
// The hostile order is written straight into the in-memory store, the way an order
// placed before the fix would already be sitting there. That keeps this a test of
// the renderer, not of the order form's validation.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PASS = 'xss-pass';
const PORT = 7600 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const {server, env} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'xss-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const order = (name, phone, email) => fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name, phone, email}})});

// a normal buyer, so the happy path is in the same list
eq((await order('منى عبد الرحمن', '01000000001', 'mona@example.com')).status, 201, 'a normal order is accepted');
eq((await order('شركة أمل & شركاهم', '01000000002', '')).status, 201, 'a name with an ampersand is accepted');

// an order that was already stored with markup in it, before the fix existed
const hostile = {
  schema: 1,
  reference: 'DE-261215-XSS1',
  state: 'awaiting_payment',
  createdAt: '2026-12-15T00:00:00.000Z',
  items: [{slug: 'restock-desk', name: '<img src=x onerror="window.__xss_item=1">', price: 299, qty: 1}],
  totals: {count: 1, subtotal: 299, total: 299, currency: 'EGP'},
  customer: {name: '<img src=x onerror="window.__xss_name=1">', phone: '01111111111', email: '"><svg onload=window.__xss_mail=1>@a.co'},
  payment: {method: 'Vodafone Cash', number: '01011673107', note: 'DE-261215-XSS1', confirmedBy: null, confirmedAt: null},
  delivery: {tokenId: null, token: null, issuedAt: null, expiresAt: null, revokedAt: null},
  history: [],
};
env.ORDERS.store.set(`order:${hostile.reference}`, JSON.stringify(hostile));
// and a stored product note, which the panel also renders
env.ORDERS.store.set('productoff:sales-invoicing-system', JSON.stringify({available: false, note: '<img src=x onerror="window.__xss_note=1">'}));

const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=/tmp/admxss-${Date.now()}`], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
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
await sleep(1500);

// the page ships no inline script at all: that is what lets script-src stay 'self'
eq(await ev(`document.querySelectorAll('script:not([src])').length`), 0, 'the panel has no inline script');

// count CSP violations from here on
await ev(`window.__csp=[];document.addEventListener('securitypolicyviolation',(e)=>window.__csp.push(e.violatedDirective));true`);

await ev(`document.getElementById('pass').value='${PASS}';document.getElementById('gateForm').requestSubmit()`);
await sleep(2500);
eq(await ev(`!document.getElementById('panel').hidden`), true, 'the panel opens with the passphrase');

// ---------- wall 1: nothing a buyer typed became markup ----------
eq(await ev('window.__xss_name === undefined'), true, 'a name stored with markup does not run');
eq(await ev('window.__xss_mail === undefined'), true, 'an email stored with markup does not run');
eq(await ev('window.__xss_item === undefined'), true, 'an item name stored with markup does not run');
eq(await ev('window.__xss_note === undefined'), true, 'a stored product note with markup does not run');
eq(await ev(`document.querySelectorAll('#orders img, #orders svg, #customerRows img, #customerRows svg, #productRows img, #productRows svg').length`), 0, 'no injected element exists anywhere in the panel');
const ordersText = await ev(`document.getElementById('orders').textContent`);
ok(ordersText.includes('<img src=x onerror='), 'the payload is shown as literal text in the order card');
const productsText = await ev(`document.getElementById('productRows').textContent`);
ok(productsText.includes('<img src=x onerror='), 'the payload is shown as literal text in the product row');
const customersText = await ev(`document.getElementById('customerRows').textContent`);
ok(customersText.includes('<svg onload='), 'the payload is shown as literal text in the customer row');

// ---------- the happy path is untouched ----------
ok(ordersText.includes('منى عبد الرحمن'), 'a normal Arabic name renders as it was typed');
ok(ordersText.includes('شركة أمل & شركاهم'), 'an ampersand renders once, not as &amp;');
ok(ordersText.includes('DE-261215-XSS1'), 'the reference still renders');

// ---------- wall 2: the policy refuses script the renderer never saw ----------
const before = await ev('window.__csp.length');
await ev(`document.body.insertAdjacentHTML('beforeend','<img id="cspProbe" src=x onerror="window.__xss_csp=1">');true`);
await sleep(600);
eq(await ev('window.__xss_csp === undefined'), true, 'an inline event handler added at runtime is refused by the CSP');
await ev(`document.body.insertAdjacentHTML('beforeend','<script>window.__xss_script=1<\\/script>');true`);
await sleep(600);
eq(await ev('window.__xss_script === undefined'), true, 'an inline script added at runtime is refused by the CSP');
ok((await ev('window.__csp.length')) > before, `the refusals are reported as CSP violations (${await ev('JSON.stringify(window.__csp)')})`);

eq(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.slice(0, 2).join(' | '));

console.log(`PASS ${checks} admin XSS checks: a buyer's name, email, item name and a stored product note stay text, no injected element exists, and the CSP refuses an inline handler and an inline script added at runtime`);
ws.close();
chrome.kill('SIGKILL');
server.close();
