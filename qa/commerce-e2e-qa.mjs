// End-to-end over real HTTP: the whole purchase path against the dev server that
// mounts the same Functions Cloudflare will run. Covers the happy path and every
// refusal the backend promises (no passphrase, wrong buyer token, wrong order,
// tampered link, revoked link, expired link, file missing).
import assert from 'node:assert/strict';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

const PASS = 'e2e-seller-pass';
const {server, env} = createServer({SELLER_PASSPHRASE: PASS});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (path, options = {}) => {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return {status: response.status, body, headers: response.headers};
};
const post = (path, body, headers = {}) => call(path, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
const del = (path, body, headers = {}) => call(path, {method: 'DELETE', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
const seller = {'x-seller-passphrase': PASS};

/* ---------- pages load ---------- */
for (const page of ['/cart/', '/order/', '/delivery/', '/admin/', '/products/']) {
  const page1 = await call(page);
  eq(page1.status, 200, `${page} serves`);
}
const adminPage = await call('/admin/');
ok(!String(adminPage.body).includes(PASS), 'the seller page does not contain the passphrase');
ok(String(adminPage.body).includes('sessionStorage'), 'the seller page keeps the passphrase in the tab only');

/* ---------- buyer places an order ---------- */
eq((await post('/api/orders', {items: [], customer: {name: 'عميل', phone: '01000000000'}})).status, 400, 'empty cart refused over HTTP');
const forged = await post('/api/orders', {items: [{slug: 'restock-desk', qty: 1, price: 5}], customer: {name: 'عميل تجربة', phone: '01000000000'}});
eq(forged.status, 201, 'order created');
eq(forged.body.totals.total, 699, 'price came from the registry, not the request');
const ref = forged.body.reference;
const buyerToken = forged.body.buyerToken;

/* ---------- the buyer can read only their own order ---------- */
eq((await call(`/api/orders?ref=${ref}&token=nope`)).status, 404, 'wrong buyer token refused');
eq((await call(`/api/orders?ref=${ref}`)).status, 404, 'missing buyer token refused');
const mine = await call(`/api/orders?ref=${ref}&token=${buyerToken}`);
eq(mine.status, 200, 'buyer reads own order');
eq(mine.body.state, 'awaiting_payment', 'starts awaiting payment');

/* ---------- the buyer cannot confirm or mint links ---------- */
eq((await post('/api/admin/confirm', {reference: ref})).status, 401, 'confirm refused without passphrase');
eq((await post('/api/admin/delivery', {reference: ref})).status, 401, 'issue refused without passphrase');
eq((await post('/api/admin/confirm', {reference: ref}, {'x-seller-passphrase': 'wrong'})).status, 401, 'wrong passphrase refused');
eq((await call('/api/admin/orders')).status, 401, 'order list refused without passphrase');
eq((await post('/api/admin/delivery', {reference: ref}, seller)).status, 409, 'link refused before payment');

/* ---------- the seller confirms payment ---------- */
const list = await call('/api/admin/orders', {headers: seller});
eq(list.body.count, 1, 'seller sees the order');
const confirmed = await post('/api/admin/confirm', {reference: ref}, seller);
eq(confirmed.status, 200, 'seller confirms');
eq(confirmed.body.state, 'paid', 'order is paid');
eq((await post('/api/admin/confirm', {reference: ref}, seller)).status, 409, 'confirming twice refused');

/* ---------- a working link, bound to one order ---------- */
const issued = await post('/api/admin/delivery', {reference: ref, hours: 2}, seller);
eq(issued.status, 200, 'seller issues a link');
const link = new URL(issued.body.link);
const token = link.searchParams.get('t');
eq(link.pathname, '/api/download', 'link points at the download endpoint');
const file = await fetch(base + link.pathname + link.search);
eq(file.status, 200, 'link downloads');
ok((await file.text()).includes(ref), 'download returns the order package');
eq((await call(`/api/download?ref=DE-000000-AAAA&t=${encodeURIComponent(token)}`)).status, 403, 'link refused for another order');
const tampered = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
eq((await call(`/api/download?ref=${ref}&t=${encodeURIComponent(tampered)}`)).status, 403, 'tampered link refused');
eq((await call(`/api/download?ref=${ref}&t=nonsense`)).status, 400, 'malformed link refused');
const probe = await call(`/api/download?ref=${ref}&t=${encodeURIComponent(token)}&check=1`);
eq(probe.status, 200, 'the delivery page probe works');
ok(probe.body.expiresAt, 'probe reports the expiry');

/* ---------- revoke, then re-issue and expire ---------- */
eq((await del('/api/admin/delivery', {reference: ref}, seller)).status, 200, 'seller revokes');
eq((await call(`/api/download?ref=${ref}&t=${encodeURIComponent(token)}`)).status, 410, 'revoked link refused');
const second = await post('/api/admin/delivery', {reference: ref, hours: 1}, seller);
const token2 = new URL(second.body.link).searchParams.get('t');
const tokenId = token2.split('.')[0];
const record = JSON.parse(await env.ORDERS.get(`dl:${tokenId}`));
await env.ORDERS.put(`dl:${tokenId}`, JSON.stringify({...record, expiresAt: new Date(Date.now() - 60000).toISOString()}));
eq((await call(`/api/download?ref=${ref}&t=${encodeURIComponent(token2)}`)).status, 410, 'expired link refused');
eq((await call(`/api/download?ref=${ref}&t=${encodeURIComponent(token2)}&check=1`)).status, 410, 'the page probe refuses an expired link too');

/* ---------- unknown order, and a missing file ---------- */
eq((await call(`/api/orders?ref=DE-000000-ZZZZ&token=${buyerToken}`)).status, 404, 'unknown order refused');
const empty = createServer({SELLER_PASSPHRASE: PASS});
empty.env.FILES = null;
// A fresh store has no orders; the point is the binding is reported, not silently skipped.
const bare = await (async () => {
  const s = empty.server;
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  const port = s.address().port;
  const made = await (await fetch(`http://127.0.0.1:${port}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل تجربة', phone: '01000000000'}})})).json();
  await fetch(`http://127.0.0.1:${port}/api/admin/confirm`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': PASS}, body: JSON.stringify({reference: made.reference})});
  const link = await (await fetch(`http://127.0.0.1:${port}/api/admin/delivery`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': PASS}, body: JSON.stringify({reference: made.reference})})).json();
  const out = await fetch(`http://127.0.0.1:${port}${new URL(link.link).pathname}${new URL(link.link).search}`);
  s.close();
  return out.status;
})();
eq(bare, 503, 'a missing file binding is reported, not faked as success');

server.close();
console.log(`PASS ${checks} end-to-end HTTP checks: pages, order create, buyer read, seller gate, confirm, link, download, wrong order, tampered, revoked, expired, missing file binding`);
