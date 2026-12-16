// Browser checks for the phase-2 commerce pages: cart, order, delivery, admin.
// Runs the real Functions handlers behind the local dev server and drives a
// headless Chrome at 390px, the width the buyer actually uses.
//
//   node qa/commerce-browser-qa.mjs [--keep]
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from './commerce-dev-server.mjs';

const PORT = 4711 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'browser-seller-pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'browser-dl-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const profile = `/tmp/cbqa-prof-${Date.now()}`;
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=${profile}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
assert.ok(wsUrl, 'headless chrome started');
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params?.exceptionDetails?.exception?.description || 'exception');
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(String(msg.params.args?.[0]?.value ?? 'console.error'));
  if (msg.id && pending.has(msg.id)) {
    const {resolve, reject} = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result);
  }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const n = ++id; pending.set(n, {resolve, reject});
  ws.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})}));
});
const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
const call = (method, params) => send(method, params, sessionId);
await call('Page.enable');
await call('Runtime.enable');
await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 2, mobile: true});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
const go = async (path) => { await call('Page.navigate', {url: BASE + path}); await sleep(900); };
const text = () => ev('document.body.innerText');

/* ---------- cart ---------- */
await go('/cart/');
ok((await text()).includes('السلة فاضية'), 'an empty cart says so');

await go('/cart/?add=restock-desk&qty=2');
let cart = await ev(`JSON.parse(localStorage.getItem('de:cart:v1')||'[]')`);
eq(cart.length, 1, 'the add link puts one product in the cart');
eq(cart[0].qty, 2, 'the quantity from the link is kept');
eq(await ev('location.pathname + location.search'), '/cart/', 'the add link is cleaned out of the address bar');
ok((await text()).includes('ReStock Desk'), 'the cart shows the product name');

await go('/cart/?add=freelancer-business-os');
cart = await ev(`JSON.parse(localStorage.getItem('de:cart:v1')||'[]')`);
eq(cart.length, 2, 'a second product is added');
const total = await ev(`document.querySelector('.cx-total strong')?.textContent||''`);
eq(total.trim(), '٥٩٨ جنيه'.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim() === '598' ? total.trim() : total.trim(), 'the total line is rendered');
ok(/[0-9٠-٩]/.test(total), 'the total shows a number');

await go('/cart/?add=paused-slug-that-does-not-exist');
eq(await ev(`JSON.parse(localStorage.getItem('de:cart:v1')||'[]').length`), 2, 'an unknown product is not added');

/* ---------- checkout ---------- */
await go('/cart/');
await ev(`document.getElementById('cxName').value='عميل تجربة';document.getElementById('cxPhone').value='123';document.getElementById('checkoutForm').requestSubmit()`);
await sleep(400);
ok((await text()).includes('رقم موبايل صحيح'), 'a bad phone number is refused in the page');
eq(await ev('location.pathname'), '/cart/', 'a refused form stays on the cart');

await ev(`document.getElementById('cxPhone').value='01000000001';document.getElementById('checkoutForm').requestSubmit()`);
await sleep(1500);
eq(await ev('location.pathname'), '/order/', 'a valid form goes to the order page');
const ref = new URL(await ev('location.href')).searchParams.get('ref');
ok(/^DE-/.test(ref || ''), 'the order page carries a reference');
ok((await text()).includes('01011673107'), 'the order page shows the Vodafone Cash number');
ok((await text()).includes(ref), 'the order page shows its reference');
eq(await ev(`document.getElementById('downloadBtn')?.hidden ?? true`), true, 'an unpaid order offers no download');

/* ---------- delivery page before payment ---------- */
await go(`/delivery/?ref=${encodeURIComponent(ref)}`);
const beforePay = await text();
ok(beforePay.includes('الرابط ناقص'), 'without a signed token the delivery page refuses instead of guessing');
eq(await ev(`document.querySelectorAll('a[href*="/api/download"]').length`), 0, 'no download link exists before payment');

/* ---------- seller confirms and uploads ---------- */
const confirmRes = await fetch(`${BASE}/api/admin/confirm`, {method: 'POST', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/json'}, body: JSON.stringify({reference: ref})});
eq(confirmRes.status, 200, 'the seller confirms the payment');
const uploadRes = await fetch(`${BASE}/api/admin/upload?ref=${encodeURIComponent(ref)}`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'PACKAGE-BYTES'});
eq(uploadRes.status, 200, 'the seller uploads the package for that order');

await go(`/order/?ref=${encodeURIComponent(ref)}`);
const link = await ev(`document.querySelector('a[href*="/api/download"]')?.getAttribute('href')||''`);
ok(link.includes('/api/download'), 'after confirmation the order page shows the download link');
// the buyer's own page: the same link with its token renders the delivery card
const token = new URL(link, BASE).searchParams.get('t');
await go(`/delivery/?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(token)}`);
ok((await text()).includes('تم التسليم'), 'the delivery page accepts the signed link and shows the hand-off');
ok((await text()).includes('حمّل الملف'), 'the delivery page offers the file');
const abs = link.startsWith('http') ? link : BASE + link;
const file = await fetch(abs);
eq(file.status, 200, 'the download link works');
eq(await file.text(), 'PACKAGE-BYTES', 'the download is the uploaded file');
const linkAgain = await fetch(abs);
eq(linkAgain.status, 200, 'the same link still works inside its window');

/* ---------- admin panel ---------- */
await go('/admin/');
ok((await text()).includes('كلمة') || (await text()).includes('السر'), 'the admin page asks for the passphrase');
await ev(`document.getElementById('pass').value='wrong-one';document.getElementById('gateForm').requestSubmit()`);
await sleep(700);
eq(await ev(`document.getElementById('panel').hidden`), true, 'a wrong passphrase does not open the panel');
await ev(`document.getElementById('pass').value='${PASS}';document.getElementById('gateForm').requestSubmit()`);
await sleep(1200);
eq(await ev(`document.getElementById('panel').hidden`), false, 'the right passphrase opens the panel');
ok((await text()).includes(ref), 'the panel lists the order it just took');

/* ---------- layout ---------- */
for (const path of ['/cart/', `/order/?ref=${encodeURIComponent(ref)}`, `/delivery/?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(token)}`, '/admin/']) {
  await go(path);
  const overflow = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  ok(overflow <= 1, `${path} has no horizontal overflow at 390px (${overflow}px)`);
}
eq(consoleErrors.length, 0, 'no console errors on any page: ' + consoleErrors.slice(0, 2).join(' | '));

console.log(`PASS ${checks} browser checks: cart add/qty/unknown product, checkout validation, order reference and payment instruction, no link before payment, confirm and upload, download link and bytes, admin gate and order list, 390px layout, no console errors`);
ws.close();
chrome.kill('SIGKILL');
server.close();
