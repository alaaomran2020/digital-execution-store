// P1-04 regression: after the payment is confirmed, the buyer receives the product
// they paid for — the right bytes, under a name that says which product it is.
//
// The mechanism, as the code implements it:
//   1. <reference>/package.zip      a package made for one order (a multi-product
//                                   order has to have one)
//   2. products/<slug>/package.zip  the product's own file, reused by every order
//                                   of that product
// so a one-product order is served that product's file, and a multi-product order is
// never served one product's file as if it were the whole order.
import assert from 'node:assert/strict';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'delivery-pass';
const port = 9800 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${port}`;
const {server} = createServer({ORDERS: memoryKV(), FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'delivery-secret'});
await new Promise((r) => server.listen(port, '127.0.0.1', r));

const seller = {'x-seller-passphrase': PASS};
const upload = async (query, bytes) => {
  const response = await fetch(`${BASE}/api/admin/upload?${query}`, {method: 'PUT', headers: {...seller, 'content-type': 'application/zip'}, body: bytes});
  return {status: response.status, body: await response.json().catch(() => null)};
};
const place = async (items, phone = '01000000001', email = 'buyer@example.com') => {
  const response = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items, customer: {name: 'مشتري', phone, email}})});
  return response.json();
};
const confirm = async (reference) => {
  const response = await fetch(`${BASE}/api/admin/confirm`, {method: 'POST', headers: {...seller, 'content-type': 'application/json'}, body: JSON.stringify({reference})});
  return {status: response.status, body: await response.json()};
};
const download = async (link) => {
  const response = await fetch(link);
  return {status: response.status, body: await response.text(), disposition: response.headers.get('content-disposition') || ''};
};

/* ---------- three products, three different packages ---------- */
eq((await upload('slug=restock-desk', 'A-PACKAGE')).status, 200, 'the restock package is uploaded');
eq((await upload('slug=freelancer-business-os', 'B-PACKAGE')).status, 200, 'the inventory package is uploaded');
eq((await upload('slug=social-seller-ecommerce-os', 'C-PACKAGE')).status, 200, 'the invoicing package is uploaded');

/* ---------- one product, one order: the right bytes ---------- */
{
  const order = await place([{slug: 'restock-desk', qty: 1}], '01000000011', 'a@example.com');
  const paid = await confirm(order.reference);
  eq(paid.status, 200, 'the payment is confirmed');
  eq(paid.body.download.ready, true, 'and the buyer is told the file is ready');
  eq(paid.body.download.source, 'product', 'served from the product package');
  const file = await download(paid.body.download.link);
  eq(file.status, 200, 'the download works');
  eq(file.body, 'A-PACKAGE', 'and the bytes are the restock package, not another product');
  ok(file.disposition.includes('restock-desk-package.zip'), `the file is named after the product (${file.disposition})`);
  const check = await fetch(`${paid.body.download.link}&check=1`);
  eq((await check.json()).ok, true, 'the delivery page probe agrees the link is live');
}

/* ---------- a second product, a second order: never the first product's file ---------- */
{
  const order = await place([{slug: 'freelancer-business-os', qty: 1}], '01000000012', 'b@example.com');
  const paid = await confirm(order.reference);
  const file = await download(paid.body.download.link);
  eq(file.body, 'B-PACKAGE', 'the inventory buyer gets the inventory package');
  ok(file.disposition.includes('freelancer-business-os-package.zip'), 'named after their product');
}

/* ---------- a multi-product order is never served one product's file ---------- */
{
  const order = await place([{slug: 'restock-desk', qty: 1}, {slug: 'freelancer-business-os', qty: 1}], '01000000013', 'c@example.com');
  const paid = await confirm(order.reference);
  eq(paid.status, 200, 'the payment is confirmed');
  eq(paid.body.download.ready, false, 'but no single product file is offered as the whole order');
  eq(paid.body.download.reason, 'multi-product order needs its own file', 'and the reason is the one the seller can act on');
  const before = await download(paid.body.download.link);
  eq(before.status, 404, 'the link exists but there is nothing to serve yet');

  const own = await upload(`ref=${order.reference}`, 'AB-PACKAGE');
  eq(own.status, 200, 'the seller uploads the order’s own package');
  eq(own.body.ready, true, 'and the order reports it ready');
  const after = await download(paid.body.download.link);
  eq(after.status, 200, 'now the same link serves it');
  eq(after.body, 'AB-PACKAGE', 'with the bytes made for this order');
  ok(after.disposition.includes('package.zip'), 'named after the order');
}

/* ---------- a product with no package: nothing is served, and the buyer is told ---------- */
{
  const order = await place([{slug: 'business-os-unified', qty: 1}], '01000000014', 'd@example.com');
  const paid = await confirm(order.reference);
  eq(paid.body.download.ready, false, 'a product with no package is not offered as ready');
  eq(paid.body.download.reason, 'no file for this product yet', 'and the reason is exact');
  eq((await download(paid.body.download.link)).status, 404, 'nothing is served');
}

/* ---------- revoking the link stops the file, and the order stays paid ---------- */
{
  const order = await place([{slug: 'social-seller-ecommerce-os', qty: 1}], '01000000015', 'e@example.com');
  const paid = await confirm(order.reference);
  eq((await download(paid.body.download.link)).body, 'C-PACKAGE', 'the invoicing buyer gets the invoicing package');
  const revoked = await fetch(`${BASE}/api/admin/delivery`, {method: 'DELETE', headers: {...seller, 'content-type': 'application/json'}, body: JSON.stringify({reference: order.reference})});
  eq(revoked.status, 200, 'the seller revokes the link');
  eq((await download(paid.body.download.link)).status, 410, 'and the old link stops serving the file');
  const read = await fetch(`${BASE}/api/orders?ref=${order.reference}&token=${order.buyerToken}`);
  const view = await read.json();
  eq(view.state, 'paid', 'the order itself is still paid');
  eq(view.download, null, 'with no live link');
}

/* ---------- re-uploading a product replaces what its buyers receive ----------
   This is the contract, not a surprise: products/<slug>/package.zip is the product.
   A new version uploaded for the product is what every order of that product gets. */
{
  eq((await upload('slug=restock-desk', 'A2-PACKAGE')).status, 200, 'the seller uploads a new restock package');
  const order = await place([{slug: 'restock-desk', qty: 1}], '01000000016', 'f@example.com');
  const paid = await confirm(order.reference);
  eq((await download(paid.body.download.link)).body, 'A2-PACKAGE', 'a new order of that product gets the new package');
}

/* ---------- the account page agrees with the delivery ---------- */
{
  const signup = await fetch(`${BASE}/api/auth/register`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email: 'g@example.com', password: 'pass1234', name: 'مشتري'})});
  const cookie = (signup.headers.get('set-cookie') || '').split(';')[0];
  const order = await place([{slug: 'freelancer-business-os', qty: 1}], '01000000017', 'g@example.com');
  await confirm(order.reference);
  const me = await fetch(`${BASE}/api/auth/me`, {headers: {cookie}});
  const body = await me.json();
  const row = body.orders.find((entry) => entry.reference === order.reference);
  ok(row, 'the order appears on the account');
  eq(row.paid, true, 'marked paid');
  eq(row.fileReady, true, 'with the file ready');
  ok(row.downloadLink, 'and a download link');
  eq((await download(`${BASE}${row.downloadLink}`)).body, 'B-PACKAGE', 'which serves the product they bought');
}

server.close();
console.log(`PASS ${checks} delivery checks: every order receives the package of the product it paid for, a multi-product order is never served one product's file, a product with no package serves nothing and says why, a revoked link stops, and the account page agrees with the delivery`);
