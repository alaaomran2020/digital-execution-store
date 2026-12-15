// A paid download is never blocked by its own counter.
//
// The counter is bookkeeping, not a gate. It failed before this fix in a way that
// cost a paying buyer his file: download.js awaited the KV write before returning
// the bytes, so once the KV daily write limit was reached (or two downloads of the
// same product landed inside one second, which KV refuses on one key) the write
// threw and the download answered 500.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {onRequestPost as createOrder} from '../functions/api/orders.js';
import {onRequestPost as confirm} from '../functions/api/admin/confirm.js';
import {onRequestPut as upload} from '../functions/api/admin/upload.js';
import {onRequestGet as stats} from '../functions/api/stats.js';
import {onRequestGet as download} from '../functions/api/download.js';
import {memoryBucket} from './commerce-dev-server.mjs';

const root = process.cwd();
let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

function fakeKV({failWrites = () => false} = {}) {
  const store = new Map();
  return {
    store,
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) {
      if (failWrites(key)) throw new Error('KV PUT failed: daily write limit reached');
      store.set(key, value);
    },
    async delete(key) { store.delete(key); },
    async list({prefix = ''} = {}) { return {keys: [...store.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({name}))}; },
  };
}

const assets = {fetch: async () => new Response(fs.readFileSync(path.join(root, 'data/products.json'), 'utf8'), {headers: {'content-type': 'application/json'}})};
const makeEnv = (kv = fakeKV()) => ({ORDERS: kv, ASSETS: assets, SELLER_PASSPHRASE: 'seller-secret', DOWNLOAD_SECRET: 'download-secret', FILES: memoryBucket()});
const req = (method, url, body, headers = {}) => new Request('https://store.example' + url, {method, headers: {'content-type': 'application/json', ...headers}, body: body ? JSON.stringify(body) : undefined});
const seller = {'x-seller-passphrase': 'seller-secret'};

/* A paid order with its file in place, ready for a download. */
async function paidOrder(env, slug = 'restock-desk', bytes = 'PAID-ZIP-BYTES') {
  const created = await (await createOrder({request: req('POST', '/api/orders', {items: [{slug, qty: 1}], customer: {name: 'عميل دافع', phone: '01000000001'}}), env})).json();
  await upload({request: new Request(`https://store.example/api/admin/upload?slug=${slug}`, {method: 'PUT', headers: {'x-seller-passphrase': 'seller-secret', 'content-type': 'application/zip'}, body: bytes}), env});
  const paid = await (await confirm({request: req('POST', '/api/admin/confirm', {reference: created.reference}, seller), env})).json();
  return {created, paid};
}

/* ---------- the counter fails, the download does not ---------- */
{
  const kv = fakeKV({failWrites: (key) => key.startsWith('stats:')});
  const env = makeEnv(kv);
  const {paid} = await paidOrder(env);
  ok(paid.download && paid.download.link, 'a confirmed order carries a download link');

  const link = new URL(paid.download.link);
  const response = await download({request: req('GET', link.pathname + link.search), env});
  eq(response.status, 200, 'a download still succeeds when the counter cannot be written');
  eq(await response.text(), 'PAID-ZIP-BYTES', 'and the buyer gets the exact bytes');
  eq(response.headers.get('content-disposition'), 'attachment; filename="restock-desk-package.zip"', 'and the file is still an attachment, named after the product');
  eq(kv.store.has('stats:restock-desk'), false, 'the counter really did fail, so this test is not passing by accident');
}

/* ---------- the same failure with the runtime's waitUntil ---------- */
{
  const waited = [];
  const env = makeEnv(fakeKV({failWrites: (key) => key.startsWith('stats:')}));
  const {paid} = await paidOrder(env);
  const link = new URL(paid.download.link);
  const response = await download({request: req('GET', link.pathname + link.search), env, waitUntil: (promise) => waited.push(promise)});
  eq(response.status, 200, 'the response is sent before the count runs');
  /* Two counters, both after the response: the product's download count and this
     order's own count (so cancelling the order can take its downloads back off). */
  eq(waited.length, 2, 'both counts were handed to waitUntil');
  await Promise.all(waited);
  ok(true, 'a failed post-response count settles without an unhandled rejection');
}

/* ---------- a working counter still counts ---------- */
{
  const env = makeEnv();
  const {paid} = await paidOrder(env);
  const link = new URL(paid.download.link);
  await download({request: req('GET', link.pathname + link.search), env});
  await download({request: req('GET', link.pathname + link.search), env});
  const counted = await (await stats({request: req('GET', '/api/stats?slug=restock-desk'), env})).json();
  eq(counted.downloads, 2, 'two real downloads are still counted twice');
}

/* ---------- one failing product does not lose the other's count ---------- */
{
  const kv = fakeKV({failWrites: (key) => key === 'stats:freelancer-business-os'});
  const env = makeEnv(kv);
  const created = await (await createOrder({request: req('POST', '/api/orders', {items: [{slug: 'restock-desk', qty: 1}, {slug: 'freelancer-business-os', qty: 1}], customer: {name: 'عميل منتجين', phone: '01000000002'}}), env})).json();
  await upload({request: new Request(`https://store.example/api/admin/upload?ref=${created.reference}`, {method: 'PUT', headers: {'x-seller-passphrase': 'seller-secret', 'content-type': 'application/zip'}, body: 'BUNDLE-ZIP'}), env});
  const paid = await (await confirm({request: req('POST', '/api/admin/confirm', {reference: created.reference}, seller), env})).json();
  const link = new URL(paid.download.link);
  eq((await download({request: req('GET', link.pathname + link.search), env})).status, 200, 'a two-product order downloads when one counter fails');
  eq(kv.store.get('stats:restock-desk'), '1', 'the counter that could be written still moved');
  eq(kv.store.has('stats:freelancer-business-os'), false, 'and the one that failed did not stop the other');
}

console.log(`PASS ${checks} download-counter checks: a paid download survives a failed counter (awaited and via waitUntil), a two-product order keeps the counter that worked, and a healthy counter still counts every real download`);
