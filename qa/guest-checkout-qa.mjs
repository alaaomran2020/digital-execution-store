// Guest checkout, end to end: a buyer with no account and no session places an
// order, the seller confirms payment, and the buyer downloads the file. Nothing
// in the flow asks for registration.
//
// Why this file exists: the owner's decision is that the store sells without
// customer accounts for now. An account is an optional convenience, never a
// requirement, and a buyer with no session must not hit a broken step.
import assert from 'node:assert/strict';
import {createServer, memoryKV} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PORT = 5800 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'guest-pass';
const kv = memoryKV();
const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'guest-secret', ORDERS: kv});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const call = async (path, {method = 'GET', body, passphrase, raw} = {}) => {
  const headers = {'content-type': 'application/json', ...(passphrase ? {'x-seller-passphrase': passphrase} : {})};
  const response = await fetch(BASE + path, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return {status: response.status, body: parsed, headers: response.headers, raw: text};
};

/* ---------- the buyer has no account and no session ---------- */
let res = await call('/api/auth/me');
eq(res.status, 401, 'no session exists before the purchase');

/* ---------- a guest order is accepted ---------- */
res = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'ضيف', phone: '01000000009', email: 'guest@example.com'}}});
eq(res.status, 201, 'a guest order is created without an account');
const reference = res.body.reference;
const buyerToken = res.body.buyerToken;
ok(/^DE-\d{6}-[A-Z0-9]{4}$/.test(reference), 'the order carries a real reference');
eq(res.body.totals.total, 299, 'the total comes from the registry');

res = await call('/api/auth/me');
eq(res.status, 401, 'placing an order does not create a session');

/* ---------- the buyer can read their own order with the buyer token only ---------- */
res = await call(`/api/orders?ref=${reference}&token=${buyerToken}`);
eq(res.status, 200, 'the buyer reads the order with the buyer token alone');
eq(res.body.state, 'awaiting_payment', 'and it is not paid yet');
eq(res.body.download, null, 'and no download exists before payment');

res = await call(`/api/orders?ref=${reference}&token=wrong-token`);
eq(res.status, 404, 'a wrong token reads nothing');

/* ---------- the seller confirms, uploads the file, issues the link ---------- */
res = await call('/api/admin/confirm', {method: 'POST', body: {reference}, passphrase: PASS});
eq(res.status, 200, 'the seller confirms the payment');
eq(res.body.state, 'paid', 'confirming is the only path to paid');

const zip = Buffer.from('PK-guest-checkout-placeholder');
const upload = await fetch(`${BASE}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: zip});
eq(upload.status, 200, 'the product file is uploaded once for the product');

res = await call('/api/admin/delivery', {method: 'POST', body: {reference}, passphrase: PASS});
eq(res.status, 200, 'the seller issues the delivery link');

/* ---------- the buyer gets the file, still with no account ---------- */
res = await call(`/api/orders?ref=${reference}&token=${buyerToken}`);
eq(res.status, 200, 'the guest buyer reads the order again');
ok(res.body.state === 'paid' || res.body.state === 'delivered', 'the order is paid or delivered, never awaiting payment');
ok(res.body.download && res.body.download.ready === true, 'and the download is ready');

const link = res.body.download.link;
ok(typeof link === 'string' && link.length > 0, 'the download link exists');
const file = await fetch(link, {redirect: 'manual'});
eq(file.status, 200, 'the guest buyer downloads the file');
const bytes = Buffer.from(await file.arrayBuffer());
ok(bytes.length > 0, 'the file has bytes');

res = await call('/api/auth/me');
eq(res.status, 401, 'and no account was created anywhere in the flow');

server.close();
console.log(`PASS ${checks} guest-checkout checks: a buyer with no account and no session orders, pays, and downloads; nothing in the flow forces registration`);
