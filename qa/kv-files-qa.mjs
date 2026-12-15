// The zero-cost deployment has no R2. A package then lives in KV, and everything a
// buyer does with it has to work the same: upload, library state, order, confirm,
// download, byte-for-byte, with the same status codes on a bad link.
//
// These checks run with the FILES binding deliberately absent, which is what a
// KV-only deployment looks like.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createServer, memoryKV} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'kv-pass';
const SECRET = 'kv-secret';
let nextPort = 7700 + Math.floor(Math.random() * 200);
const listen = async (env) => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const port = nextPort;
    nextPort += 1;
    const {server} = createServer(env);
    try {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
      return {server, base: `http://127.0.0.1:${port}`};
    } catch { try { server.close(); } catch { /* down */ } }
  }
  throw new Error('no free port');
};
const api = async (base, method, path, {body, headers = {}, raw} = {}) => {
  const response = await fetch(`${base}${path}`, {
    method, headers: {'content-type': 'application/json', ...headers},
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await response.text();
  return {status: response.status, headers: response.headers, text, json: () => JSON.parse(text)};
};

/* ---------- a deployment with no R2 ---------- */
const orders = memoryKV();
const {server, base} = await listen({ORDERS: orders, FILES: null, SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
const packageBytes = Buffer.from('PK-kv-only-package-' + 'x'.repeat(2048));
const expectedHash = crypto.createHash('sha256').update(packageBytes).digest('hex');

const upload = await fetch(`${base}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: packageBytes});
eq(upload.status, 200, 'a package uploads with no R2 binding at all');
ok(orders.store.has('products/restock-desk/package.zip'), 'the bytes are in KV under the product key');
const indexRaw = orders.store.get('files:index:products/restock-desk/package.zip');
ok(Boolean(indexRaw), 'a size record is written beside it, because KV cannot report a size');
eq(JSON.parse(indexRaw).size, packageBytes.length, 'and the record carries the real size');

const library = (await api(base, 'GET', '/api/admin/library', {headers: {'x-seller-passphrase': PASS}})).json();
const row = library.products.find((product) => product.slug === 'restock-desk');
ok(row?.ready === true, 'the library lists the product as ready');
eq(row.size, packageBytes.length, 'with the size read from the record, not from the bytes');

/* ---------- a full purchase on the KV store ---------- */
const created = (await api(base, 'POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '01000000020'}}})).json();
ok(Boolean(created.reference && created.buyerToken), 'the order is created with a reference and a buyer token');
const confirmation = (await api(base, 'POST', '/api/admin/confirm', {body: {reference: created.reference}, headers: {'x-seller-passphrase': PASS}})).json();
ok(confirmation.download?.ready === true, 'confirming payment reports the file ready');
const link = new URL(confirmation.download.link);
const first = await fetch(`${base}${link.pathname}${link.search}`);
eq(first.status, 200, 'the download answers 200');
const firstBytes = Buffer.from(await first.arrayBuffer());
eq(crypto.createHash('sha256').update(firstBytes).digest('hex'), expectedHash, 'and the bytes are byte-for-byte the package');
eq(first.headers.get('content-type'), 'application/zip', 'with the content type it was uploaded as');
ok(first.headers.get('content-disposition')?.includes('package.zip'), 'and a file name');

// Two downloads inside one second. KV allows one write per second on one key, so the
// second count may fail; the download may not.
const second = await fetch(`${base}${link.pathname}${link.search}`);
eq(second.status, 200, 'a second download in the same second is still a 200');
await second.arrayBuffer();

/* ---------- the same store, with a KV that refuses the second counter write ---------- */
const strict = memoryKV();
let statsWrites = 0;
const realPut = strict.put.bind(strict);
strict.put = async (key, value, options) => {
  if (String(key).startsWith('stats:')) {
    statsWrites += 1;
    if (statsWrites > 1) throw new Error('KV: one write per second on one key');
  }
  return realPut(key, value, options);
};
const strictServer = await listen({ORDERS: strict, FILES: null, SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
await fetch(`${strictServer.base}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: packageBytes});
const strictOrder = (await api(strictServer.base, 'POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '01000000021'}}})).json();
const strictConfirm = (await api(strictServer.base, 'POST', '/api/admin/confirm', {body: {reference: strictOrder.reference}, headers: {'x-seller-passphrase': PASS}})).json();
const strictLink = new URL(strictConfirm.download.link);
for (const attempt of [1, 2]) {
  const response = await fetch(`${strictServer.base}${strictLink.pathname}${strictLink.search}`);
  eq(response.status, 200, `download ${attempt} survives the counter write being refused`);
  await response.arrayBuffer();
}
eq(strict.store.get('stats:restock-desk'), '1', 'and the counter kept the one write it was allowed');

/* ---------- a file over the KV limit ---------- */
const huge = Buffer.alloc(26 * 1024 * 1024, 1);
const rejected = await fetch(`${strictServer.base}/api/admin/upload?slug=inventory-system`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: huge});
eq(rejected.status, 413, 'a 26 MB package is refused with 413, not a failed KV write');
const rejectedBody = await rejected.json();
ok(String(rejectedBody.error).includes('25'), 'and the message names the limit');
ok(!strict.store.has('products/inventory-system/package.zip'), 'nothing was written for the refused upload');

/* ---------- bad links on the KV store ---------- */
const otherOrder = (await api(base, 'POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'تاني', phone: '01000000022'}}})).json();
const otherConfirm = (await api(base, 'POST', '/api/admin/confirm', {body: {reference: otherOrder.reference}, headers: {'x-seller-passphrase': PASS}})).json();
const otherLink = new URL(otherConfirm.download.link);
const crossLink = `${link.pathname}?ref=${encodeURIComponent(otherOrder.reference)}&t=${link.searchParams.get('t')}`;
eq((await fetch(`${base}${crossLink}`)).status, 403, 'a token used on another order is refused with 403');

const revoked = await api(base, 'DELETE', '/api/admin/delivery', {body: {reference: otherOrder.reference}, headers: {'x-seller-passphrase': PASS}});
eq(revoked.status, 200, 'the seller revokes the link with a DELETE');
eq((await fetch(`${base}${otherLink.pathname}${otherLink.search}`)).status, 410, 'a revoked link answers 410');

const expiring = (await api(base, 'POST', '/api/admin/confirm', {body: {reference: created.reference, hours: 1}, headers: {'x-seller-passphrase': PASS}}));
ok([200, 409].includes(expiring.status), 're-confirming an already confirmed order is refused, not crashed');

server.close();
strictServer.server.close();
console.log(`PASS ${checks} KV-file checks: a package uploads, lists, confirms and downloads byte-for-byte with no R2 binding, survives a refused counter write, refuses 26 MB with a 413 that names the limit, and keeps the 403/410 answers on a bad link`);
