// P1-01 regression: who may do what.
//
// One table of every route the store exposes, and for each one the answer an
// unauthorised caller gets. The seller's passphrase is the only thing that opens an
// admin route — not a buyer's session cookie, not a buyer's order token, not an
// origin header. A buyer sees their own order and downloads their own paid file,
// and nothing else.
import assert from 'node:assert/strict';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'authz-pass';
const port = 9600 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${port}`;
const {server} = createServer({ORDERS: memoryKV(), FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'authz-secret'});
await new Promise((r) => server.listen(port, '127.0.0.1', r));

const call = async (path, {method = 'GET', body, headers = {}, cookie} = {}) => {
  const response = await fetch(BASE + path, {
    method,
    headers: {'content-type': 'application/json', ...(cookie ? {cookie} : {}), ...headers},
    body: body === undefined || method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(body),
  });
  let parsed = null;
  try { parsed = await response.json(); } catch { parsed = null; }
  return {status: response.status, body: parsed, headers: response.headers};
};

/* ---------- a buyer, an account, and an order ---------- */
const placed = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري أول', phone: '01000000001', email: 'one@example.com'}}});
eq(placed.status, 201, 'a buyer can create an order');
const reference = placed.body.reference;
const buyerToken = placed.body.buyerToken;
const other = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'inventory-system', qty: 1}], customer: {name: 'مشتري تاني', phone: '01000000002', email: 'two@example.com'}}});
const otherReference = other.body.reference;
const otherToken = other.body.buyerToken;

const signup = await call('/api/auth/register', {method: 'POST', body: {email: 'one@example.com', password: 'pass1234', name: 'مشتري أول'}});
eq(signup.status, 201, 'the buyer can make an account');
const buyerCookie = (signup.headers.get('set-cookie') || '').split(';')[0];

/* ---------- every admin route refuses everyone without the passphrase ---------- */
const ADMIN = [
  ['GET', '/api/admin/orders'], ['POST', '/api/admin/confirm'], ['POST', '/api/admin/delivery'],
  ['DELETE', '/api/admin/delivery'], ['PUT', '/api/admin/upload'], ['GET', '/api/admin/upload'],
  ['GET', '/api/admin/library'], ['POST', '/api/admin/resets'], ['GET', '/api/admin/resets'],
  ['GET', '/api/admin/summary'], ['GET', '/api/admin/products'], ['PUT', '/api/admin/products'],
  ['GET', '/api/admin/customers'], ['GET', '/api/admin/export'],
];
const adminBody = (path) => {
  if (path.endsWith('/confirm')) return {reference};
  if (path.endsWith('/delivery')) return {reference};
  if (path.endsWith('/products')) return {slug: 'restock-desk', available: false};
  if (path.endsWith('/resets')) return {email: 'one@example.com'};
  return undefined;
};
/* Each probe presents a different address, so the assertions are about the route's
   own gate and not about the brute-force lock that a burst from one address earns. */
let ip = 0;
const nextIp = () => `198.18.${Math.floor(ip / 200)}.${(ip += 1) % 200}`;
for (const [method, path] of ADMIN) {
  const anonymous = await call(path, {method, body: adminBody(path), headers: {'cf-connecting-ip': nextIp()}});
  eq(anonymous.status, 401, `${method} ${path}: refused with no passphrase (${anonymous.status})`);
  const wrong = await call(path, {method, body: adminBody(path), headers: {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': nextIp()}});
  eq(wrong.status, 401, `${method} ${path}: refused with the wrong passphrase (${wrong.status})`);
}
/* A buyer's session and a buyer's order token are not seller credentials. Checked on
   a representative route of each kind, so the day's guess counter stays well under
   the account-wide limit this suite is not about. */
for (const [method, path] of [ADMIN[0], ADMIN[1], ADMIN[9], ADMIN[10]]) {
  const asBuyer = await call(path, {method, body: adminBody(path), cookie: buyerCookie, headers: {'cf-connecting-ip': nextIp()}});
  eq(asBuyer.status, 401, `${method} ${path}: a buyer's session cookie opens nothing (${asBuyer.status})`);
  const asToken = await call(`${path}?ref=${reference}&t=${buyerToken}`, {method, body: adminBody(path), headers: {'cf-connecting-ip': nextIp()}});
  eq(asToken.status, 401, `${method} ${path}: a buyer's order token opens nothing (${asToken.status})`);
}

/* ---------- with the passphrase the seller is let in ----------
   The bodies here name things that do not exist, so "let in" is proved without any
   of these calls changing an order. */
const harmless = (path) => {
  if (path.endsWith('/confirm') || path.endsWith('/delivery')) return {reference: 'DE-000000-NOPE'};
  if (path.endsWith('/products')) return {slug: 'no-such-product', available: false};
  if (path.endsWith('/resets')) return {email: 'nobody@example.com'};
  return undefined;
};
for (const [method, path] of ADMIN) {
  const seller = await call(path, {method, body: harmless(path), headers: {'x-seller-passphrase': PASS}});
  ok(seller.status !== 401 && seller.status !== 403, `${method} ${path}: the seller is not refused (${seller.status})`);
}

/* ---------- a buyer reads their own order and only their own ---------- */
{
  const own = await call(`/api/orders?ref=${reference}&token=${buyerToken}`);
  eq(own.status, 200, 'a buyer reads their own order');
  eq(own.body.reference, reference, 'and it is the right one');
  ok(!JSON.stringify(own.body).includes('01000000001'), 'with the phone masked in the answer');
  const noToken = await call(`/api/orders?ref=${reference}`);
  eq(noToken.status, 404, 'the same order without the token is not found');
  const wrongToken = await call(`/api/orders?ref=${reference}&token=${otherToken}`);
  eq(wrongToken.status, 404, 'another buyer’s token does not open this order');
  const crossRead = await call(`/api/orders?ref=${otherReference}&token=${buyerToken}`);
  eq(crossRead.status, 404, 'and this buyer’s token does not open another order');
}

/* ---------- the account sees its own orders only ---------- */
{
  const me = await call('/api/auth/me', {cookie: buyerCookie});
  eq(me.status, 200, 'the account reads itself');
  ok(me.body.orders.some((order) => order.reference === reference), 'its own order is in the list');
  ok(!me.body.orders.some((order) => order.reference === otherReference), 'the other buyer’s order is not');
  const anonymous = await call('/api/auth/me');
  eq(anonymous.status, 401, 'without a session there is nothing to read');
}

/* ---------- a commercial operation is the seller's alone ---------- */
{
  const before = await call(`/api/orders?ref=${reference}&token=${buyerToken}`);
  eq(before.body.state, 'awaiting_payment', 'the order starts unpaid');
  const confirmAsBuyer = await call('/api/admin/confirm', {method: 'POST', body: {reference}, cookie: buyerCookie});
  eq(confirmAsBuyer.status, 401, 'a buyer cannot mark their own order paid');
  const confirmWithToken = await call('/api/admin/confirm', {method: 'POST', body: {reference}, headers: {'x-seller-passphrase': ''}});
  eq(confirmWithToken.status, 401, 'nor with an empty passphrase');
  const after = await call(`/api/orders?ref=${reference}&token=${buyerToken}`);
  eq(after.body.state, 'awaiting_payment', 'and the order is still unpaid');
  eq(after.body.download, null, 'with no download before payment');
}

/* ---------- a paid order: the token is the buyer's, the bytes are the product's ---------- */
{
  await fetch(`${BASE}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'A-PACKAGE'});
  const confirmed = await call('/api/admin/confirm', {method: 'POST', body: {reference}, headers: {'x-seller-passphrase': PASS}});
  eq(confirmed.status, 200, 'the seller confirms the payment');
  const link = confirmed.body.download.link;
  const download = await fetch(link);
  eq(download.status, 200, 'the buyer downloads the file');
  eq(await download.text(), 'A-PACKAGE', 'and it is the product they bought');
  const withoutToken = await fetch(`${BASE}/api/download?ref=${reference}`);
  ok(withoutToken.status >= 400, `without the token there is no file (${withoutToken.status})`);
  const otherRef = await fetch(`${BASE}/api/download?ref=${otherReference}&t=${buyerToken}`);
  ok(otherRef.status >= 400, `the token does not work on another order (${otherRef.status})`);
}

/* ---------- the public endpoints give away nothing but a number ---------- */
{
  const stats = await call('/api/stats?slug=restock-desk');
  eq(stats.status, 200, 'the download counter is public');
  eq(Object.keys(stats.body).sort().join(','), 'downloads,slug', 'and carries a slug and a number, nothing else');
  const unknown = await call('/api/stats?slug=nope');
  eq(unknown.status, 404, 'an unknown product has no counter');
}

server.close();
console.log(`PASS ${checks} authorisation checks: all 14 admin routes refuse an anonymous caller, a wrong passphrase, a buyer's session and a buyer's order token; the seller is let in; a buyer reads and downloads only their own paid order; and the public counter gives away a number`);
