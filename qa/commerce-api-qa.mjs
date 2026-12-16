// Tests for the Cloudflare Pages Functions: handlers called directly with a fake
// KV namespace, a fake ASSETS binding and an in-memory R2 bucket.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {onRequestPost as createOrder, onRequestGet as readOrder} from '../functions/api/orders.js';
import {onRequestGet as listOrders} from '../functions/api/admin/orders.js';
import {onRequestPost as confirm} from '../functions/api/admin/confirm.js';
import {onRequestPost as issue, onRequestDelete as revoke} from '../functions/api/admin/delivery.js';
import {onRequestPut as upload, onRequestGet as fileStatus} from '../functions/api/admin/upload.js';
import {onRequestGet as library} from '../functions/api/admin/library.js';
import {onRequestGet as stats} from '../functions/api/stats.js';
import {onRequestGet as download} from '../functions/api/download.js';
import {memoryBucket} from './commerce-dev-server.mjs';

const root = process.cwd();
let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

function fakeKV() {
  const store = new Map();
  return {
    store,
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, value); },
    async list({prefix = ''} = {}) { return {keys: [...store.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({name}))}; },
  };
}
const assets = {fetch: async () => new Response(fs.readFileSync(path.join(root, 'data/products.json'), 'utf8'), {headers: {'content-type': 'application/json'}})};
const env = () => ({
  ORDERS: fakeKV(),
  ASSETS: assets,
  SELLER_PASSPHRASE: 'seller-secret',
  DOWNLOAD_SECRET: 'download-secret',
  FILES: memoryBucket(),
});
const req = (method, url, body, headers = {}) => new Request('https://store.example' + url, {method, headers: {'content-type': 'application/json', ...headers}, body: body ? JSON.stringify(body) : undefined});
const seller = {'x-seller-passphrase': 'seller-secret'};

/* ---------- create ---------- */
let e = env();
eq((await createOrder({request: req('POST', '/api/orders', {items: [], customer: {}}), env: e})).status, 400, 'empty cart refused');
eq((await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'nope', qty: 1}], customer: {name: 'اسم', phone: '01000000000'}}), env: e})).status, 400, 'unknown product refused');
eq((await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'اسم', phone: '123'}}), env: e})).status, 400, 'bad phone refused');
const created = await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 2, price: 1}], customer: {name: 'عميل تجربة', phone: '01000000000', email: 'a@b.co'}}), env: e});
eq(created.status, 201, 'order created');
const payload = await created.json();
ok(/^DE-\d{6}-[A-Z0-9]{4}$/.test(payload.reference), 'reference issued: ' + payload.reference);
eq(payload.totals.total, 598, 'server used the registry price, not the client price');
ok(typeof payload.buyerToken === 'string' && payload.buyerToken.length > 20, 'buyer token issued');
const ref = payload.reference;

/* ---------- an unpaid order carries no link anywhere ---------- */
eq((await readOrder({request: req('GET', `/api/orders?ref=${ref}&token=wrong`), env: e})).status, 404, 'wrong buyer token refused');
const unpaid = await readOrder({request: req('GET', `/api/orders?ref=${ref}&token=${payload.buyerToken}`), env: e});
eq(unpaid.status, 200, 'buyer reads own order');
const unpaidBody = await unpaid.json();
eq(unpaidBody.state, 'awaiting_payment', 'order starts awaiting payment');
eq(unpaidBody.download, null, 'no download before payment is confirmed');
eq(unpaid.headers.get('cache-control'), 'no-store, max-age=0', 'the buyer read is never cached');
ok(!JSON.stringify(unpaidBody.customer).includes('01000000000'), 'buyer response masks the phone');
eq((await listOrders({request: req('GET', '/api/admin/orders', null, seller), env: e}).then((r) => r.json())).orders[0].delivery.token, null, 'the seller list shows no token before payment');

/* ---------- seller gate ---------- */
eq((await listOrders({request: req('GET', '/api/admin/orders'), env: e})).status, 401, 'list without passphrase refused');
eq((await listOrders({request: req('GET', '/api/admin/orders', null, {'x-seller-passphrase': 'nope'}), env: e})).status, 401, 'wrong passphrase refused');
eq((await confirm({request: req('POST', '/api/admin/confirm', {reference: ref}), env: e})).status, 401, 'confirm without passphrase refused');
eq((await upload({request: req('PUT', `/api/admin/upload?ref=${ref}`, null, {'x-seller-passphrase': 'nope'}), env: e})).status, 401, 'upload without passphrase refused');

/* ---------- confirming payment also mints the buyer's link ---------- */
const confirmed = await confirm({request: req('POST', '/api/admin/confirm', {reference: ref}, seller), env: e});
eq(confirmed.status, 200, 'seller confirms payment');
const confirmedBody = await confirmed.json();
eq(confirmedBody.state, 'paid', 'order is paid after confirmation');
ok(confirmedBody.download?.page?.includes('/delivery/?ref='), 'confirmation returns the buyer page link');
ok(confirmedBody.download?.link?.includes('/api/download?ref='), 'confirmation returns the direct download link');
eq(confirmedBody.download.ready, false, 'the link reports the file is not uploaded yet');
/* A repeat confirm is the same success, not a refusal: a lost response must not
   tell the seller the payment failed. The order still moves to paid once. */
const reconfirmResponse = await confirm({request: req('POST', '/api/admin/confirm', {reference: ref}, seller), env: e});
eq(reconfirmResponse.status, 200, 'a repeated confirmation answers 200');
const reconfirmBody = await reconfirmResponse.json();
eq(reconfirmBody?.state, 'paid', 'and the order is paid, once');
eq(reconfirmBody?.alreadyConfirmed, true, 'and the repeat is marked as the same confirmation');

const afterPay = await (await readOrder({request: req('GET', `/api/orders?ref=${ref}&token=${payload.buyerToken}`), env: e})).json();
eq(afterPay.state, 'paid', 'the buyer page sees the paid state with the same link');
ok(afterPay.download?.link?.includes('/api/download?ref='), 'the buyer read carries the download link');

/* ---------- upload the package, then the buyer downloads it ---------- */
const statusBefore = await (await fileStatus({request: req('GET', `/api/admin/upload?ref=${ref}`, null, seller), env: e})).json();
eq(statusBefore.ready, false, 'file status reports the missing package');
const uploaded = await upload({request: new Request(`https://store.example/api/admin/upload?ref=${ref}`, {method: 'PUT', headers: {'x-seller-passphrase': 'seller-secret', 'content-type': 'application/zip'}, body: 'ZIP-BYTES'}), env: e});
eq(uploaded.status, 200, 'seller uploads the package');
eq((await uploaded.json()).ready, true, 'upload reports the file is ready');
const statusAfter = await (await fileStatus({request: req('GET', `/api/admin/upload?ref=${ref}`, null, seller), env: e})).json();
eq(statusAfter.size, 9, 'file status reports the size');

const buyer = await (await readOrder({request: req('GET', `/api/orders?ref=${ref}&token=${payload.buyerToken}`), env: e})).json();
eq(buyer.download.ready, true, 'the buyer link is ready after the upload');
const good = await download({request: req('GET', new URL(buyer.download.link).pathname + new URL(buyer.download.link).search), env: e});
eq(good.status, 200, 'valid link downloads');
eq(await good.text(), 'ZIP-BYTES', 'download returns the uploaded bytes');
eq((await download({request: req('GET', `/api/download?ref=DE-261212-ZZZZ&t=${encodeURIComponent(new URL(buyer.download.link).searchParams.get('t'))}`), env: e})).status, 403, 'wrong order refused');

const token = new URL(buyer.download.link).searchParams.get('t');
const tampered = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=${encodeURIComponent(tampered)}`), env: e})).status, 403, 'tampered token refused');
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=garbage`), env: e})).status, 400, 'malformed token refused');

/* ---------- revoke, re-issue, expire ---------- */
eq((await revoke({request: req('DELETE', '/api/admin/delivery', {reference: ref}, seller), env: e})).status, 200, 'seller revokes the link');
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=${encodeURIComponent(token)}`), env: e})).status, 410, 'revoked link refused');
const revokedRead = await (await readOrder({request: req('GET', `/api/orders?ref=${ref}&token=${payload.buyerToken}`), env: e})).json();
eq(revokedRead.download, null, 'a revoked link disappears from the buyer page');

const again = await (await issue({request: req('POST', '/api/admin/delivery', {reference: ref, hours: 1}, seller), env: e})).json();
const token2 = new URL(again.download.page).searchParams.get('t');
const record = JSON.parse(await e.ORDERS.get(`dl:${token2.split('.')[0]}`));
await e.ORDERS.put(`dl:${token2.split('.')[0]}`, JSON.stringify({...record, expiresAt: new Date(Date.now() - 60000).toISOString()}));
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=${encodeURIComponent(token2)}`), env: e})).status, 410, 'expired link refused');

/* ---------- unconfigured bindings fail loudly ---------- */
const bare = {...env(), SELLER_PASSPHRASE: '', DOWNLOAD_SECRET: '', FILES: null};
eq((await listOrders({request: req('GET', '/api/admin/orders', null, seller), env: bare})).status, 503, 'missing passphrase binding is reported');
/* A deployment with no download secret must record the payment it was told about
   and refuse to pretend a link exists. The order is fresh, because the earlier one
   is already confirmed and a repeat confirm is the same success by design. */
const noSecretOrder = await (await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل بدون سر', phone: '01000000021'}}), env: e})).json();
const noSecret = await confirm({request: req('POST', '/api/admin/confirm', {reference: noSecretOrder.reference}, seller), env: {...e, DOWNLOAD_SECRET: '', ORDERS: e.ORDERS}});
eq(noSecret.status, 200, 'the payment is recorded even when the link cannot be made');
const noSecretBody = await noSecret.json();
eq(noSecretBody.download, null, 'and no link is faked');
ok(String(noSecretBody.warning || '').includes('download secret'), 'the reason is reported to the seller');
eq(noSecretBody.state, 'paid', 'the order is paid, so the seller can retry the link later');


/* ---------- the product library: one upload, every order of that product ---------- */
const lib = env();
eq((await library({request: req('GET', '/api/admin/library'), env: lib})).status, 401, 'the library is gated too');
const emptyLib = await (await library({request: req('GET', '/api/admin/library', null, seller), env: lib})).json();
// The count comes from the registry so pausing or adding a product never
// breaks this test; what matters is that the library lists exactly the
// published set and nothing paused.
const publishedSlugs = JSON.parse(fs.readFileSync(path.join(root, 'data/products.json'), 'utf8'))
  .filter((product) => product.status === 'published')
  .map((product) => product.slug)
  .sort();
eq(emptyLib.count, publishedSlugs.length, 'the library lists the published products');
eq(emptyLib.products.map((row) => row.slug).sort(), publishedSlugs, 'the library lists exactly the published set');
eq(emptyLib.ready, 0, 'nothing uploaded yet');

const putProduct = (slug, body) => upload({request: new Request(`https://store.example/api/admin/upload?slug=${slug}`, {method: 'PUT', headers: {'x-seller-passphrase': 'seller-secret', 'content-type': 'application/zip'}, body}), env: lib});
eq((await putProduct('restock-desk', 'PRODUCT-PACKAGE')).status, 200, 'seller uploads the product file once');
const libAfter = await (await library({request: req('GET', '/api/admin/library', null, seller), env: lib})).json();
eq(libAfter.ready, 1, 'the library reports one product ready');
const desk = libAfter.products.find((row) => row.slug === 'restock-desk');
eq(desk.ready, true, 'the uploaded product shows as ready');
eq(desk.size, 15, 'the library reports the file size');
eq((await putProduct('No Spaces', 'x')).status, 400, 'an invalid slug is refused');

// two orders of the same product, neither with its own upload
const orderOne = await (await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل أول', phone: '01000000001'}}), env: lib})).json();
const orderTwo = await (await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 3}], customer: {name: 'عميل تاني', phone: '01000000002'}}), env: lib})).json();
await confirm({request: req('POST', '/api/admin/confirm', {reference: orderOne.reference}, seller), env: lib});
await confirm({request: req('POST', '/api/admin/confirm', {reference: orderTwo.reference}, seller), env: lib});

for (const [order, label] of [[orderOne, 'first'], [orderTwo, 'second']]) {
  const read = await (await readOrder({request: req('GET', `/api/orders?ref=${order.reference}&token=${order.buyerToken}`), env: lib})).json();
  eq(read.download.ready, true, `${label} order resolves to the product file with no per-order upload`);
  eq(read.download.source, 'product', `${label} order reports the product library as the source`);
  const got = await download({request: req('GET', new URL(read.download.link).pathname + new URL(read.download.link).search), env: lib});
  eq(got.status, 200, `${label} order downloads`);
  eq(await got.text(), 'PRODUCT-PACKAGE', `${label} order gets the product package`);
}

// a per-order copy wins over the product file
const orderThree = await (await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل تالت', phone: '01000000003'}}), env: lib})).json();
await confirm({request: req('POST', '/api/admin/confirm', {reference: orderThree.reference}, seller), env: lib});
await upload({request: new Request(`https://store.example/api/admin/upload?ref=${orderThree.reference}`, {method: 'PUT', headers: {'x-seller-passphrase': 'seller-secret'}, body: 'CUSTOM-COPY'}), env: lib});
const custom = await (await readOrder({request: req('GET', `/api/orders?ref=${orderThree.reference}&token=${orderThree.buyerToken}`), env: lib})).json();
eq(custom.download.source, 'order', 'a per-order copy is reported as the source');
eq(await (await download({request: req('GET', new URL(custom.download.link).pathname + new URL(custom.download.link).search), env: lib})).text(), 'CUSTOM-COPY', 'the per-order copy is what the buyer downloads');

// a multi-product order needs its own copy
const mixedResponse = await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 1}, {slug: 'freelancer-business-os', qty: 1}], customer: {name: 'عميل رابع', phone: '01000000004'}}), env: lib});
const mixed = await mixedResponse.json();
ok(Boolean(mixed.reference), `the multi-product order is created (${mixedResponse.status} ${JSON.stringify(mixed).slice(0, 100)})`);
await confirm({request: req('POST', '/api/admin/confirm', {reference: mixed.reference}, seller), env: lib});
const mixedRead = await (await readOrder({request: req('GET', `/api/orders?ref=${mixed.reference}&token=${mixed.buyerToken}`), env: lib})).json();
eq(mixedRead.download.ready, false, 'a multi-product order waits for its own file');
eq(mixedRead.download.reason, 'multi-product order needs its own file', 'and says why');


/* ---------- the download counter is a real count, never a seeded number ---------- */
const counter = env();
const statFor = async (slug) => (await (await stats({request: req('GET', `/api/stats?slug=${slug}`), env: counter})).json()).downloads;
eq(await statFor('restock-desk'), 0, 'a fresh counter reads zero');
eq((await stats({request: req('GET', '/api/stats?slug=nope'), env: counter})).status, 404, 'an unknown product has no counter');
eq((await stats({request: req('GET', '/api/stats'), env: counter})).status, 400, 'a missing slug is refused');
const counted = await (await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل عدّاد', phone: '01000000007'}}), env: counter})).json();
await confirm({request: req('POST', '/api/admin/confirm', {reference: counted.reference}, seller), env: counter});
await upload({request: new Request('https://store.example/api/admin/upload?slug=restock-desk', {method: 'PUT', headers: {'x-seller-passphrase': 'seller-secret'}, body: 'COUNTED-ZIP'}), env: counter});
const countedRead = await (await readOrder({request: req('GET', `/api/orders?ref=${counted.reference}&token=${counted.buyerToken}`), env: counter})).json();
eq(await statFor('restock-desk'), 0, 'a link that was only created does not count');
eq((await download({request: req('GET', new URL(countedRead.download.link).pathname + new URL(countedRead.download.link).search), env: counter})).status, 200, 'the first real download happens');
eq(await statFor('restock-desk'), 1, 'one real download is counted once');
eq((await download({request: req('GET', new URL(countedRead.download.link).pathname + new URL(countedRead.download.link).search), env: counter})).status, 200, 'the same link downloads again');
eq(await statFor('restock-desk'), 2, 'a second real download counts again');
eq(await statFor('freelancer-business-os'), 0, 'other products stay at zero');
eq((await download({request: req('GET', `/api/download?ref=${counted.reference}&t=garbage`), env: counter})).status, 400, 'a refused link is not counted');
eq(await statFor('restock-desk'), 2, 'refused attempts never move the number');

console.log(`PASS ${checks} commerce API checks: create, unpaid has no link, seller gate, confirm-and-mint, upload, download, wrong order, tampered, revoked, expired, unconfigured bindings, product library reuse, per-order override, multi-product order, real download counter`);
