// Tests for the Cloudflare Pages Functions: handlers called directly with a fake
// KV namespace, a fake ASSETS binding and a fake R2 bucket.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {onRequestPost as createOrder, onRequestGet as readOrder} from '../functions/api/orders.js';
import {onRequestGet as listOrders} from '../functions/api/admin/orders.js';
import {onRequestPost as confirm} from '../functions/api/admin/confirm.js';
import {onRequestPost as issue, onRequestDelete as revoke} from '../functions/api/admin/delivery.js';
import {onRequestGet as download} from '../functions/api/download.js';

const root = process.cwd();
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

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
const files = new Map();
const env = () => ({
  ORDERS: fakeKV(),
  ASSETS: assets,
  SELLER_PASSPHRASE: 'seller-secret',
  DOWNLOAD_SECRET: 'download-secret',
  FILES: {get: async (key) => (files.has(key) ? {body: files.get(key), httpMetadata: {contentType: 'application/octet-stream'}} : null)},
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
eq(payload.totals.total, 1398, 'server used the registry price, not the client price');
ok(typeof payload.buyerToken === 'string' && payload.buyerToken.length > 20, 'buyer token issued');

/* ---------- buyer read ---------- */
eq((await readOrder({request: req('GET', `/api/orders?ref=${payload.reference}&token=wrong`), env: e})).status, 404, 'wrong buyer token refused');
const read = await readOrder({request: req('GET', `/api/orders?ref=${payload.reference}&token=${payload.buyerToken}`), env: e});
eq(read.status, 200, 'buyer reads own order');
const readBody = await read.json();
eq(readBody.state, 'awaiting_payment', 'order starts awaiting payment');
ok(!JSON.stringify(readBody.customer).includes('01000000000'), 'buyer response masks the phone');

/* ---------- seller gate ---------- */
eq((await listOrders({request: req('GET', '/api/admin/orders'), env: e})).status, 401, 'list without passphrase refused');
eq((await listOrders({request: req('GET', '/api/admin/orders', null, {'x-seller-passphrase': 'nope'}), env: e})).status, 401, 'wrong passphrase refused');
const list = await listOrders({request: req('GET', '/api/admin/orders', null, seller), env: e});
eq((await list.json()).count, 1, 'seller lists orders');
eq((await confirm({request: req('POST', '/api/admin/confirm', {reference: payload.reference}), env: e})).status, 401, 'confirm without passphrase refused');
const confirmed = await confirm({request: req('POST', '/api/admin/confirm', {reference: payload.reference}, seller), env: e});
eq(confirmed.status, 200, 'seller confirms payment');
eq((await confirmed.json()).state, 'paid', 'order is paid after confirmation');
eq((await confirm({request: req('POST', '/api/admin/confirm', {reference: payload.reference}, seller), env: e})).status, 409, 'double confirmation refused');

/* ---------- delivery ---------- */
eq((await issue({request: req('POST', '/api/admin/delivery', {reference: payload.reference, hours: 2}), env: e})).status, 401, 'issue without passphrase refused');
const issued = await issue({request: req('POST', '/api/admin/delivery', {reference: payload.reference, hours: 2}, seller), env: e});
eq(issued.status, 200, 'seller issues a delivery link');
const issuedBody = await issued.json();
ok(issuedBody.link.includes('/api/download?ref='), 'link points at the download endpoint');
const token = decodeURIComponent(issuedBody.link.split('&t=')[1]);
const ref = payload.reference;
files.set(`${ref}/package.zip`, 'payload-bytes');

const good = await download({request: req('GET', `/api/download?ref=${ref}&t=${encodeURIComponent(token)}`), env: e});
eq(good.status, 200, 'valid link downloads');
eq(await good.text(), 'payload-bytes', 'download returns the file bytes');
eq((await download({request: req('GET', `/api/download?ref=DE-261212-ZZZZ&t=${encodeURIComponent(token)}`), env: e})).status, 403, 'wrong order refused');
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=${encodeURIComponent(token.slice(0, -2) + 'AA')}`), env: e})).status, 403, 'tampered token refused');
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=garbage`), env: e})).status, 400, 'malformed token refused');

// revoke
eq((await revoke({request: req('DELETE', '/api/admin/delivery', {reference: ref}), env: e})).status, 401, 'revoke without passphrase refused');
eq((await revoke({request: req('DELETE', '/api/admin/delivery', {reference: ref}, seller), env: e})).status, 200, 'seller revokes the link');
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=${encodeURIComponent(token)}`), env: e})).status, 410, 'revoked link refused');

// expired: issue again, then move the stored expiry into the past
const again = await (await issue({request: req('POST', '/api/admin/delivery', {reference: ref, hours: 1}, seller), env: e})).json();
const token2 = decodeURIComponent(again.link.split('&t=')[1]);
const record = JSON.parse(await e.ORDERS.get(`dl:${token2.split('.')[0]}`));
await e.ORDERS.put(`dl:${token2.split('.')[0]}`, JSON.stringify({...record, expiresAt: new Date(Date.now() - 60000).toISOString()}));
eq((await download({request: req('GET', `/api/download?ref=${ref}&t=${encodeURIComponent(token2)}`), env: e})).status, 410, 'expired link refused');

// unconfigured bindings fail loudly instead of silently passing
const bare = {...env(), SELLER_PASSPHRASE: '', DOWNLOAD_SECRET: '', FILES: null};
eq((await listOrders({request: req('GET', '/api/admin/orders', null, seller), env: bare})).status, 503, 'missing passphrase binding is reported');
const bareIssued = await issue({request: req('POST', '/api/admin/delivery', {reference: ref, hours: 1}, seller), env: {...e, DOWNLOAD_SECRET: ''}});
eq(bareIssued.status, 503, 'missing download secret is reported');

console.log(`PASS ${checks} commerce API checks: create, buyer read, seller gate, confirm, issue, download, wrong order, tampered, revoked, expired, unconfigured bindings`);
