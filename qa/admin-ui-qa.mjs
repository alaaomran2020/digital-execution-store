// The panel's three new sections in a browser: products with a switch, customers
// with a search, and the CSV download.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PORT = 5900 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'ui-pass';
const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'ui-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'منى عبد الرحمن', phone: '01000000001', email: 'mona@example.com'}})});

const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=/tmp/admui-${Date.now()}`], {stdio: ['ignore', 'ignore', 'pipe']});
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
await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 1000, deviceScaleFactor: 2, mobile: true});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};

await call('Page.navigate', {url: `${BASE}/admin/`});
await sleep(1200);
await ev(`document.getElementById('pass').value='${PASS}';document.getElementById('gateForm').requestSubmit()`);
await sleep(2000);
const text = await ev('document.body.innerText');
ok(text.includes('المنتجات الرقمية'), 'the products section is there');
ok(text.includes('العملاء'), 'the customers section is there');
ok(text.includes('تصدير الطلبات'), 'the export section is there');
ok(text.includes('الملف: مش مرفوع'), 'a product with no file says so');
ok(text.includes('منى عبد الرحمن'), 'a buyer from the orders appears in the customers list');

// switching a product off from the panel
const before = await ev(`document.querySelector('[data-toggle="restock-desk"]').textContent`);
await ev(`document.querySelector('[data-toggle="restock-desk"]').click()`);
await sleep(1200);
const after = await ev(`document.querySelector('[data-toggle="restock-desk"]').textContent`);
ok(before !== after, 'the switch changes the button state');
ok((await ev('document.body.innerText')).includes('موقوف'), 'the row says the product is stopped');
const blocked = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل', phone: '01000000002'}})});
eq(blocked.status, 409, 'and the server refuses a new order for it');
await ev(`document.querySelector('[data-toggle="restock-desk"]').click()`);
await sleep(1200);
const restored = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل', phone: '01000000002'}})});
eq(restored.status, 201, 'switching it back on lets orders through again');

// customer search
await ev(`document.getElementById('customerQuery').value='mona@example.com';document.getElementById('customerSearch').click()`);
await sleep(1200);
const filtered = await ev('document.getElementById("customerRows").innerText');
ok(filtered.includes('mona@example.com'), 'the search finds the buyer');
ok(!filtered.includes('مفيش عملاء مطابقين'), 'and the list is not empty');

// the CSV download starts and the button reports it
await ev(`window.__clicked=false;const a=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){window.__clicked=true;};document.getElementById('exportBtn').click()`);
await sleep(1500);
eq(await ev('window.__clicked'), true, 'the export button starts a download');
ok((await ev(`document.getElementById('exportOut').innerText`)).includes('اتنزّل'), 'and says the file is down');

const overflow = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
ok(overflow <= 1, `the panel has no horizontal overflow at 390px (${overflow}px)`);
eq(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.slice(0, 2).join(' | '));

console.log(`PASS ${checks} admin UI checks: products with a working switch that blocks orders, customers with search, CSV download, 390px layout, no console errors`);
ws.close();
chrome.kill('SIGKILL');
server.close();
