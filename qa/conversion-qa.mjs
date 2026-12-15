// The checkout, driven in a real browser.
//
// What it proves, in the order a buyer meets it:
//   - the amount due is on the card that commits the order, and it follows the
//     quantity (CRO-1);
//   - a product the seller switched off ends in a sentence the buyer can act on,
//     with a WhatsApp route that keeps the sale alive (CRO-2);
//   - the ordinary path still creates an order and lands on the order page.
//
// It drives Chrome over the DevTools protocol, the same way
// qa/static-mode-qa.mjs does, so it needs no package installed.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer, memoryKV} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PORT = 5500 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;

// One store, with one product switched off from the panel: the exact state a
// buyer meets when a page is still cached after the seller turned it off.
const kv = memoryKV();
await kv.put('productoff:restock-desk', '1');
const {server} = createServer({SELLER_PASSPHRASE: 'conv-pass', DOWNLOAD_SECRET: 'conv-secret', ORDERS: kv});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=/tmp/conversion-${Date.now()}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
if (!wsUrl) { server.close(); chrome.kill('SIGKILL'); throw new Error('chrome did not start'); }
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
const go = async (p) => { await call('Page.navigate', {url: BASE + p}); await sleep(1000); };

/* ---------- CRO-1: the amount is where the buyer commits ---------- */
await go('/cart/?add=restock-desk');
eq(await ev("document.getElementById('cxAmount').textContent"), '299 جنيه', 'the checkout card shows the amount due');
eq(await ev("document.getElementById('cxDue').hidden"), false, 'and shows it without being asked');
await ev("document.querySelector('[data-act=\"plus\"]').click()");
await sleep(250);
eq(await ev("document.getElementById('cxAmount').textContent"), '598 جنيه', 'the amount follows the quantity');
await ev("document.querySelector('[data-act=\"minus\"]').click()");
await sleep(250);
eq(await ev("document.getElementById('cxAmount').textContent"), '299 جنيه', 'and back again');

/* ---------- CRO-2: a switched-off product has a way out ---------- */
await ev("document.getElementById('cxName').value='عميل تجريبي'");
await ev("document.getElementById('cxPhone').value='01000000002'");
await ev("document.getElementById('checkoutForm').requestSubmit()");
await sleep(1500);
const text = await ev('document.body.innerText');
ok(text.includes('مش متاح'), 'a switched-off product says so in the buyer own words');
ok(text.includes('واتساب'), 'and offers the WhatsApp route');
const wa = await ev("document.getElementById('cxWa')?.getAttribute('href') || ''");
ok(wa.startsWith('https://wa.me/201011673107'), 'the fallback opens the store own WhatsApp with the cart in the message');
ok(wa.includes(encodeURIComponent('ReStock Desk').slice(0, 8)), 'the message names the product');
eq(await ev("document.querySelector('#checkoutForm button[type=\"submit\"]').disabled"), false, 'the button is usable again, not stuck on submitting');

/* ---------- the ordinary path still works ---------- */
await kv.delete('productoff:restock-desk');
await go('/cart/?add=restock-desk');
await ev("document.getElementById('cxName').value='عميل تجريبي'");
await ev("document.getElementById('cxPhone').value='01000000002'");
await ev("document.getElementById('checkoutForm').requestSubmit()");
await sleep(1800);
const path = await ev('location.pathname');
const href = await ev('location.href');
eq(path, '/order/', 'a normal order lands on the order page');
ok(/ref=DE-\d{6}-[A-Z0-9]{4}/.test(href), 'with a real order reference from the server');
const orderText = await ev('document.body.innerText');
ok(orderText.includes('فودافون كاش'), 'and the payment instructions');
ok(orderText.includes('299'), 'and the amount to transfer');

eq(consoleErrors.length, 0, 'no console errors through the whole checkout: ' + consoleErrors.slice(0, 2).join(' | '));

ws.close();
chrome.kill('SIGKILL');
server.close();
console.log(`PASS ${checks} conversion checks: the amount sits at the commit point and follows quantity, a switched-off product ends in a clear message with a WhatsApp route, and the ordinary order still reaches the order page`);
