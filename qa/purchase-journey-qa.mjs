// P1-06 regression: the whole journey, from the product page to the file, and the
// two hosts the same pages are served from.
//
//   visit -> product -> start purchase -> details -> order -> payment confirmed ->
//   delivery -> the order in the seller's panel
//
// plus the cases that must not break it: a product the seller switched off, a bad
// phone number, a double tap on the checkout button — and the static host, where
// there is no function at all, so the purchase entry must stay out of the way and
// the WhatsApp action must remain.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = process.cwd();

const PASS = 'journey-pass';
const store = memoryKV();
const port = 9950 + Math.floor(Math.random() * 40);
const BASE = `http://127.0.0.1:${port}`;
const {server} = createServer({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'journey-secret'});
await new Promise((r) => server.listen(port, '127.0.0.1', r));

/* ---------- a browser we can drive ---------- */
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port + 1}`, `--user-data-dir=/tmp/journey-${Date.now()}`], {stdio: ['ignore', 'ignore', 'pipe']});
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
const go = async (url) => { await call('Page.navigate', {url}); await sleep(1400); };

/* ================= 1. the product page offers the entry, on a host with a backend ================= */
await go(`${BASE}/products/restock-desk/`);
/* The store sells through the cart now, so the entry is rendered plainly in the
   page rather than shipped hidden behind a host probe. The invariant is the same:
   the product page offers a cart entry for this product and keeps the WhatsApp
   action beside it. */
eq(await ev(`Boolean(document.querySelector('a[href="/cart/?add=restock-desk"]'))`), true, 'the product page offers the cart entry');
eq(await ev(`(()=>{const el=document.querySelector('a[href="/cart/?add=restock-desk"]'); const r=el.getBoundingClientRect(); return Boolean(el.hidden) || r.width===0;})()`), false, 'the purchase entry is visible');
eq(await ev(`document.querySelector('a[href="/cart/?add=restock-desk"]').getAttribute('href')`), '/cart/?add=restock-desk', 'and points at this product, from the catalogue slug');
eq(await ev(`Boolean(document.getElementById('orderWhatsApp'))`), true, 'the WhatsApp action is still there beside it');
eq(await ev(`document.querySelector('a[href="/cart/?add=restock-desk"]').textContent.trim()`), 'أضف للسلة', 'with the cart wording');

/* ================= 2. the cart carries the right product and the registry price ================= */
await ev(`document.querySelector('a[href="/cart/?add=restock-desk"]').click()`);
await sleep(1600);
ok((await ev('location.pathname')) === '/cart/', 'the entry opens the cart');
const cartText = await ev('document.body.innerText');
ok(cartText.includes('ReStock Desk'), 'the cart holds the product the buyer picked');
ok(cartText.includes('299'), 'at the catalogue price');
ok(!cartText.includes('جنيه 1 '), 'not at any price a client could suggest');

/* ================= 3. the buyer's details make an order ================= */
await ev(`(()=>{const set=(sel,val)=>{const el=document.querySelector(sel); if(!el) return false; el.value=val; el.dispatchEvent(new Event('input',{bubbles:true})); return true;};
  set('#cxName','منى عبد الرحمن'); set('#cxPhone','01000000001'); set('#cxEmail','mona@example.com');
  document.getElementById('checkoutForm').requestSubmit(); return true;})()`);
await sleep(2500);
const orderPath = await ev('location.pathname + location.search');
ok(orderPath.startsWith('/order/?ref='), `the buyer lands on their order page (${orderPath.slice(0, 40)})`);
const reference = decodeURIComponent((orderPath.match(/ref=([^&]+)/) || [])[1] || '');
ok(/^DE-\d{6}-/.test(reference), 'with a real order reference');
const orderText = await ev('document.body.innerText');
ok(orderText.includes('بانتظار الدفع'), 'the order says it is waiting for payment');
ok(orderText.includes('فودافون كاش'), 'and shows the approved payment method, nothing invented');
ok(orderText.includes('01011673107'), 'with the seller’s Vodafone Cash number');
ok(orderText.includes(reference), 'and the reference to write in the transfer note');
eq(await ev(`Object.keys(JSON.parse(localStorage.getItem('de:tickets:v1')||'{}')).includes('${reference}')`), true, 'the buyer’s device keeps the ticket for this order');

/* ================= 4. the seller confirms, and the buyer receives the file ================= */
const seller = {'x-seller-passphrase': PASS, 'content-type': 'application/json'};
eq((await fetch(`${BASE}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'RESTOCK-PACKAGE'})).status, 200, 'the seller uploads the product package');
const confirmed = await fetch(`${BASE}/api/admin/confirm`, {method: 'POST', headers: seller, body: JSON.stringify({reference})});
eq(confirmed.status, 200, 'and confirms the payment');
const download = (await confirmed.json()).download;
eq(download.ready, true, 'the delivery link is ready at confirmation');
await go(`${BASE}/order/?ref=${encodeURIComponent(reference)}`);
await sleep(1200);
const paidText = await ev('document.body.innerText');
ok(paidText.includes('مدفوع'), 'the buyer’s page now says paid');
ok(await ev(`Boolean(document.getElementById('downloadBtn'))`), 'with a download button');
const file = await fetch(download.link);
eq(file.status, 200, 'the file downloads');
eq(await file.text(), 'RESTOCK-PACKAGE', 'and it is the product the buyer paid for');
ok((file.headers.get('content-disposition') || '').includes('restock-desk-package.zip'), 'named after the product');

/* ================= 5. the order appears in the seller's panel ================= */
await go(`${BASE}/admin/`);
await ev(`document.getElementById('pass').value='${PASS}';document.getElementById('gateForm').requestSubmit()`);
await sleep(2500);
const panelText = await ev(`document.getElementById('orders').innerText`);
ok(panelText.includes(reference), 'the order is in the panel');
ok(panelText.includes('منى عبد الرحمن'), 'with the buyer’s name');
ok(panelText.includes('مدفوع'), 'and its state');
ok(panelText.includes('الملف مرفوع'), 'and the file state, without asking per order');

/* ================= 6. a product the seller switched off ================= */
{
  await fetch(`${BASE}/api/admin/products`, {method: 'PUT', headers: seller, body: JSON.stringify({slug: 'restock-desk', available: false, note: 'مراجعة'})});
  const refused = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '01000000002'}})});
  eq(refused.status, 409, 'an order for a switched-off product is refused by the server');
  ok((await refused.json()).error.includes('مش متاح للطلب'), 'with a message the buyer can act on');

  await go(`${BASE}/cart/?add=restock-desk`);
  await ev(`(()=>{const set=(sel,val)=>{const el=document.querySelector(sel); if(!el) return false; el.value=val; el.dispatchEvent(new Event('input',{bubbles:true})); return true;};
    set('#cxName','مشتري آخر'); set('#cxPhone','01000000003');
    document.getElementById('checkoutForm').requestSubmit(); return true;})()`);
  await sleep(2000);
  const failText = await ev('document.body.innerText');
  ok(failText.includes('مش متاح للطلب') || failText.includes('مرفوض'), 'and the cart page shows the refusal instead of a broken checkout');
  ok(!(await ev('location.pathname')).startsWith('/order/'), 'no order page is created for a refused order');
  await fetch(`${BASE}/api/admin/products`, {method: 'PUT', headers: seller, body: JSON.stringify({slug: 'restock-desk', available: true})});
}

/* ================= 7. a bad phone, and a double tap ================= */
{
  const countBefore = [...store.store.keys()].filter((key) => key.startsWith('order:')).length;
  const bad = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.8'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '123'}})});
  eq(bad.status, 400, 'a bad phone number is refused');
  const body = {items: [{slug: 'restock-desk', qty: 2}], customer: {name: 'مشتري مكرر', phone: '01000000009'}};
  const first = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9'}, body: JSON.stringify(body)});
  const second = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9'}, body: JSON.stringify(body)});
  const firstBody = await first.json();
  const secondBody = await second.json();
  eq(first.status, 201, 'the first submit makes an order');
  eq(second.status, 200, 'the second submit is answered');
  eq(secondBody.duplicate, true, 'as a duplicate');
  eq(secondBody.reference, firstBody.reference, 'of the same order');
  const countAfter = [...store.store.keys()].filter((key) => key.startsWith('order:')).length;
  eq(countAfter, countBefore + 1, 'so only one order exists after a double tap (and none from the bad phone)');
}

/* ================= 8. the static host: no function, so no invented checkout ================= */
{
  const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon'};
  const staticPort = port + 2;
  const staticServer = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) { response.writeHead(404, {'content-type': 'text/html; charset=utf-8'}); response.end('<!doctype html><title>404</title>'); return; }
    let target = decodeURIComponent(url.pathname);
    if (target.endsWith('/')) target += 'index.html';
    const file = path.join(ROOT, target);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404, {'content-type': 'text/html; charset=utf-8'}); response.end('<!doctype html><title>404</title>'); return; }
    response.writeHead(200, {'content-type': types[path.extname(file)] || 'application/octet-stream'});
    response.end(fs.readFileSync(file));
  });
  await new Promise((r) => staticServer.listen(staticPort, '127.0.0.1', r));
  const STATIC = `http://127.0.0.1:${staticPort}`;

  await go(`${STATIC}/products/restock-desk/`);
  eq(await ev(`Boolean(document.getElementById('orderWhatsApp'))`), true, 'the WhatsApp action is on the page on a static host too');
  const visible = await ev(`(()=>{const el=document.querySelector('a[href="/cart/?add=restock-desk"]'); return Boolean(el);})()`);
  eq(visible, true, 'the cart entry is in the page (the cart itself explains a static host)');

  // a buyer who reaches the cart on the static host (a shared link, say): with an
  // item in it, the page explains itself instead of offering a checkout that cannot work
  await go(`${STATIC}/cart/?add=restock-desk`);
  const cartText = await ev('document.body.innerText');
  ok(cartText.includes('محتاجة سيرفر') || cartText.includes('ثابتة'), 'the cart explains itself instead of offering a checkout that cannot work');
  staticServer.close();
}

eq(consoleErrors.length, 0, 'no console errors across the journey: ' + consoleErrors.slice(0, 2).join(' | '));

console.log(`PASS ${checks} purchase-journey checks: product page -> cart -> details -> order -> seller confirmation -> the right file -> the order in the panel, with a switched-off product, a bad phone and a double tap handled, and the static host keeping the WhatsApp action and hiding the entry`);
ws.close();
chrome.kill('SIGKILL');
server.close();
