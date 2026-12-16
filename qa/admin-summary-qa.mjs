// The seller's numbers, counted from real orders.
import assert from 'node:assert/strict';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PORT = 5500 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'summary-pass';
const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'summary-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const call = async (path, {method = 'GET', body, passphrase} = {}) => {
  const response = await fetch(BASE + path, {method, headers: {'content-type': 'application/json', ...(passphrase ? {'x-seller-passphrase': passphrase} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return {status: response.status, body: parsed};
};

let res = await call('/api/admin/summary');
eq(res.status, 401, 'the summary is seller-only');

res = await call('/api/admin/summary', {passphrase: PASS});
eq(res.status, 200, 'the seller reads the summary');
eq(res.body.orders.total, 0, 'a fresh store reports zero orders');
eq(res.body.orders.confirmedRevenue, 0, 'and zero confirmed revenue');
eq(res.body.products.length, 0, 'and no product rows');
ok(Array.isArray(res.body.daily), 'daily counts are an array');

const place = (slug, qty, email) => call('/api/orders', {method: 'POST', body: {items: [{slug, qty}], customer: {name: 'عميل', phone: '01000000001', email}}});
const paid1 = await place('restock-desk', 1, 'one@example.com');
const paid2 = await place('freelancer-business-os', 2, 'two@example.com');
const unpaid = await place('restock-desk', 1, 'three@example.com');
for (const reference of [paid1.body.reference, paid2.body.reference]) {
  await call('/api/admin/confirm', {method: 'POST', body: {reference}, passphrase: PASS});
}
await fetch(`${BASE}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'ZIP'});

res = await call('/api/admin/summary', {passphrase: PASS});
eq(res.body.orders.total, 3, 'three orders are counted');
eq(res.body.orders.byState.awaiting_payment, 1, 'one is still waiting for payment');
eq(res.body.orders.byState.paid, 2, 'two are paid');
eq(res.body.orders.confirmedRevenue, 299 + 598, 'confirmed revenue counts only the paid orders');
eq(res.body.orders.pendingRevenue, 299, 'pending revenue is kept separate');
eq(res.body.buyers, 3, 'three different buyers');

const restock = res.body.products.find((row) => row.slug === 'restock-desk');
eq(restock.orders, 2, 'the product row counts every order of it');
eq(restock.qty, 2, 'and the copies sold');
eq(restock.confirmed, 299, 'but only the confirmed money');
const inventory = res.body.products.find((row) => row.slug === 'freelancer-business-os');
eq(inventory.confirmed, 598, 'the second product counts its own confirmed money');

// one real download moves the counter the summary reports
const link = (await call(`/api/admin/orders`, {passphrase: PASS})).body.orders.find((row) => row.reference === paid1.body.reference);
const issued = await call('/api/admin/delivery', {method: 'POST', body: {reference: paid1.body.reference}, passphrase: PASS});
const downloadUrl = issued.body.direct || issued.body.link;
await fetch(BASE + new URL(downloadUrl, BASE).pathname + new URL(downloadUrl, BASE).search);
res = await call('/api/admin/summary', {passphrase: PASS});
eq(res.body.products.find((row) => row.slug === 'restock-desk').downloads, 1, 'a real download shows up in the report');

console.log(`PASS ${checks} admin summary checks: seller gate, zero on a fresh store, states, confirmed vs pending money, per-product rows, real download counts`);
server.close();
