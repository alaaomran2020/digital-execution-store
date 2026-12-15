// FUN-01 / STA-01 regression: the panel and its reports keep working past the first
// thousand orders, and a panel load costs a handful of KV operations instead of one
// per order.
//
// The store here holds 1,500 orders: 1,200 written by the current code (each key
// carries its index row in metadata) and 300 written the old way, with no row, to
// prove the fallback still counts them. KV's own rules are the ones that matter —
// a list page is 1,000 keys, and one invocation may make 1,000 KV operations — so
// the assertions are about both: the numbers are complete, and the cost is small.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

const ROOT = process.cwd();
const load = (name) => import(path.join(ROOT, 'functions/api', name));
const lib = await load('_lib.js');
const summaryApi = await load('admin/summary.js');
const ordersApi = await load('admin/orders.js');
const exportApi = await load('admin/export.js');
const customersApi = await load('admin/customers.js');
const productsApi = await load('admin/products.js');

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PASS = 'scale-pass';
const products = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/products.json'), 'utf8'));
const assets = {fetch: async () => new Response(JSON.stringify(products), {headers: {'content-type': 'application/json'}})};

function countingKV() {
  const kv = memoryKV();
  const ops = {get: 0, put: 0, list: 0};
  const original = {get: kv.get.bind(kv), put: kv.put.bind(kv), list: kv.list.bind(kv), delete: kv.delete.bind(kv)};
  kv.get = async (key) => { ops.get += 1; return original.get(key); };
  kv.put = async (key, value, options) => { ops.put += 1; return original.put(key, value, options); };
  kv.list = async (options) => { ops.list += 1; return original.list(options); };
  kv.delete = async (key) => original.delete(key);
  kv.ops = ops;
  return kv;
}

const kv = countingKV();
const env = {ORDERS: kv, ASSETS: assets, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'scale-secret', ACCOUNTS_OPEN: '1'};
const seller = {'x-seller-passphrase': PASS};
const get = (url) => new Request('https://store.example' + url, {headers: seller});

/* ---------- seed: 1,200 orders written now, 300 written the old way ---------- */
const day = (i) => new Date(Date.UTC(2026, 10, 1 + (i % 40), 9, 0, 0)).toISOString();
let paidTotal = 0;
for (let i = 0; i < 1200; i += 1) {
  const {order} = await lib.createOrder(env, {
    items: [{slug: 'restock-desk', name: 'ReStock Desk', price: 299, qty: 1}],
    customer: {name: `عميل ${i}`, phone: `0100000${String(10000 + i)}`, email: `c${i}@example.com`},
  });
  const stored = {...order, createdAt: day(i)};
  if (i % 3 === 0) { stored.state = 'paid'; stored.payment = {...stored.payment, confirmedAt: day(i)}; paidTotal += 299; }
  await lib.writeOrder(env, stored);
}
for (let i = 0; i < 300; i += 1) {
  const reference = `DE-261101-L${String(i).padStart(3, '0')}`;
  kv.store.set(`order:${reference}`, JSON.stringify({
    schema: 1, reference, state: 'awaiting_payment', createdAt: day(i + 500),
    items: [{slug: 'freelancer-business-os', name: 'Freelancer Business OS', price: 299, qty: 2}],
    totals: {count: 2, subtotal: 598, total: 598, currency: 'EGP'},
    customer: {name: `قديم ${i}`, phone: `0110000${String(10000 + i)}`, email: `old${i}@example.com`},
    payment: {method: 'Vodafone Cash', number: '01011673107', note: reference, confirmedBy: null, confirmedAt: null},
    delivery: {tokenId: null, token: null, issuedAt: null, expiresAt: null, revokedAt: null},
    history: [],
  }));
}
eq(kv.store.size >= 1500, true, `the store holds ${kv.store.size} keys (1,200 new-shape orders + 300 old-shape)`);

/* ---------- the summary counts all of them, cheaply ---------- */
{
  const before = {...kv.ops};
  const response = await summaryApi.onRequestGet({request: get('/api/admin/summary'), env});
  const body = await response.json();
  const cost = (kv.ops.get - before.get) + (kv.ops.list - before.list) + (kv.ops.put - before.put);
  eq(response.status, 200, 'the summary answers');
  eq(body.orders.total, 1500, `the summary counts all 1,500 orders (${body.orders.total})`);
  eq(body.partial, false, 'and says the count is complete');
  eq(body.orders.confirmedRevenue, paidTotal, `confirmed revenue is the sum of the paid orders (${body.orders.confirmedRevenue})`);
  eq(body.orders.byState.awaiting_payment, 800 + 300, 'every unpaid order is counted');
  eq(body.orders.byState.paid, 400, 'and every paid one');
  ok(body.products.length >= 2, 'both products appear');
  const restock = body.products.find((row) => row.slug === 'restock-desk');
  eq(restock.orders, 1200, 'the per-product count is complete');
  eq(restock.confirmed, 400 * 299, 'and its confirmed money is right');
  /* 1,200 orders carry their row in the key metadata, so they cost key pages and no
     reads. The 300 written before the index existed are read once each — that is the
     fallback, and it is why the ceiling here is a little over 300 and not 1,500. */
  ok(cost < 320, `one summary over 1,500 orders costs ${cost} KV operations (300 of them are old-shape orders read once; a read per order would be 1,500)`);
}

/* ---------- the order list pages through everything ---------- */
{
  const before = {...kv.ops};
  const seen = new Set();
  let cursor = null;
  let pages = 0;
  let count = 0;
  do {
    const url = `/api/admin/orders?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const response = await ordersApi.onRequestGet({request: get(url), env});
    const body = await response.json();
    eq(response.status, 200, `page ${pages + 1} answers`);
    count = body.count;
    eq(body.orders.length <= 100, true, `page ${pages + 1} carries at most a hundred orders (${body.orders.length})`);
    for (const order of body.orders) seen.add(order.reference);
    cursor = body.nextCursor;
    pages += 1;
    if (pages > 40) break;
  } while (cursor);
  eq(count, 1500, 'the total is the whole store, not the page');
  eq(seen.size, 1500, `every order is reachable by paging (${seen.size} seen in ${pages} pages)`);
  const cost = (kv.ops.get - before.get) + (kv.ops.list - before.list);
  ok(cost < 2000, `paging the whole store costs ${cost} KV operations (within one invocation's 1,000-op limit per request)`);
  const page = await ordersApi.onRequestGet({request: get('/api/admin/orders?limit=2'), env});
  const body = await page.json();
  ok(body.orders.every((order) => order.file && typeof order.file.ready === 'boolean'), 'each order carries its file state, so the panel never asks per order');
  ok(body.nextCursor, 'and the page says how to ask for the next one');
}

/* ---------- the export and the customer list cover everything ---------- */
{
  const response = await exportApi.onRequestGet({request: get('/api/admin/export'), env});
  const csv = await response.text();
  const rows = csv.split('\r\n').filter(Boolean);
  eq(rows.length - 1, 1500, `the CSV carries every order (${rows.length - 1} rows)`);
  ok(csv.includes('عميل 1199') || csv.includes('عميل 0'), 'a new-shape buyer is in the file');
  ok(csv.includes('قديم 299'), 'an old-shape buyer is in the file too');
  eq(response.headers.get('x-orders-partial'), '0', 'and the file says it is complete');

  const customers = await customersApi.onRequestGet({request: get('/api/admin/customers'), env});
  const body = await customers.json();
  eq(body.count, 1500, `the customer list counts every buyer (${body.count})`);
  ok(body.customers.length <= 200, 'and shows the first two hundred of them');
}

/* ---------- product counts add up ---------- */
{
  const response = await productsApi.onRequestGet({request: get('/api/admin/products'), env});
  const body = await response.json();
  const total = body.products.reduce((sum, row) => sum + row.orders, 0);
  eq(total, 1500, `every order is counted against a product (${total})`);
  const inventory = body.products.find((row) => row.slug === 'freelancer-business-os');
  eq(inventory.orders, 300, 'including the 300 orders written the old way');
  eq(inventory.confirmedOrders, 0, 'and none of them is counted as paid');
}

/* ---------- a returning customer's login does not scan the store ---------- */
{
  const register = await load('auth/register.js');
  const login = await load('auth/login.js');
  const post = (path, body) => new Request('https://store.example' + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  const first = await register.onRequestPost({request: post('/api/auth/register', {email: 'c5@example.com', password: 'pass1234', name: 'عميل'}), env});
  eq(first.status, 201, 'an account is created on top of the 1,500 orders');
  const firstLogin = await login.onRequestPost({request: post('/api/auth/login', {email: 'c5@example.com', password: 'pass1234'}), env});
  eq(firstLogin.status, 200, 'the first login works');
  const before = kv.ops.get;
  const secondLogin = await login.onRequestPost({request: post('/api/auth/login', {email: 'c5@example.com', password: 'pass1234'}), env});
  const cost = kv.ops.get - before;
  eq(secondLogin.status, 200, 'a returning customer logs in');
  ok(cost < 20, `and that login costs ${cost} KV reads, not one per order in the store (1,500 orders)`);
}

/* ---------- the panel: one page, a few requests, and a way to see the rest ---------- */
{
  const store = memoryKV();
  const port = 9400 + Math.floor(Math.random() * 100);
  const base = `http://127.0.0.1:${port}`;
  const {server, env: panelEnv} = createServer({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'scale-panel'});
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  for (let i = 0; i < 120; i += 1) {
    await lib.createOrder({ORDERS: store, ASSETS: assets, FILES: panelEnv.FILES}, {
      items: [{slug: 'restock-desk', name: 'ReStock Desk', price: 299, qty: 1}],
      customer: {name: `عميل ${i}`, phone: `0100000${String(20000 + i)}`, email: `p${i}@example.com`},
    });
  }

  const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port + 1}`, `--user-data-dir=/tmp/admscale-${Date.now()}`], {stdio: ['ignore', 'ignore', 'pipe']});
  let wsUrl = null;
  chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
  for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const apiCalls = [];
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Network.requestWillBeSent' && msg.params.request.url.includes('/api/')) apiCalls.push(msg.params.request.url.replace(base, '').split('?')[0]);
    if (msg.id && pending.has(msg.id)) { const {resolve, reject} = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); }
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, {resolve, reject}); ws.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})})); });
  const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
  const call = (m, p) => send(m, p, sessionId);
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 900, deviceScaleFactor: 2, mobile: true});
  const ev = async (expression) => { const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true}); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };

  await call('Page.navigate', {url: `${base}/admin/`});
  await sleep(1500);
  await ev(`document.getElementById('pass').value='${PASS}';document.getElementById('gateForm').requestSubmit()`);
  await sleep(3000);
  const firstLoadCalls = apiCalls.length;
  const cards = await ev(`document.querySelectorAll('#orders .cx-card[data-ref]').length`);
  eq(cards, 50, `the panel renders the first page (${cards} cards)`);
  ok(firstLoadCalls <= 8, `a panel load over 120 orders makes ${firstLoadCalls} API calls, not one per order`);
  ok(!apiCalls.some((url) => url === '/api/admin/upload'), 'and never asks for a file state per order');
  ok((await ev(`document.getElementById('summary').textContent`)).includes('120'), 'the header says how many orders exist in total');
  ok((await ev(`!document.getElementById('moreOrders').hidden`)), 'and a "load more" control appears');
  ok((await ev(`document.getElementById('moreOrders').textContent`)).includes('70'), 'saying how many are left');

  await ev(`document.getElementById('moreOrders').click()`);
  await sleep(2000);
  const after = await ev(`document.querySelectorAll('#orders .cx-card[data-ref]').length`);
  eq(after, 100, `clicking it appends the next page (${after} cards)`);
  ok((await ev(`document.getElementById('moreOrders').textContent`)).includes('20'), 'and the count left goes down');

  ws.close(); chrome.kill('SIGKILL'); server.close();
}

console.log(`PASS ${checks} admin-scale checks: 1,500 orders counted completely by the summary, the export, the customer list and the product counts, the whole store reachable by paging, a summary that costs key pages plus one read per old-shape order instead of a read per order, and a panel that loads one page with a "load more" instead of one request per order`);
