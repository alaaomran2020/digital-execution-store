// End-to-end over real HTTP: the whole purchase path against the dev server that
// mounts the same Functions Cloudflare will run. Covers the happy path and every
// refusal the backend promises (no passphrase, wrong buyer token, wrong order,
// tampered link, revoked link, expired link, missing file, missing bindings).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const publishedSlugs = JSON.parse(fs.readFileSync('data/products.json', 'utf8'))
  .filter((row) => row.status === 'published').map((row) => row.slug);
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

/* ---------- the phase-2 pages exist but are not part of the live flow ----------
   They ship on a delivery branch, so the invariant is not "the files are gone":
   it is that nothing on the published site links to them, they stay out of the
   index, and the catalogue never points a buyer at a cart that is not switched
   on yet. */
for (const page of ['/cart/', '/order/', '/delivery/', '/admin/', '/account/', '/reset/']) {
  const res = await call(page);
  eq(res.status, 200, `${page} is served from the repo`);
  ok(/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(res.body), `${page} carries noindex`);
}
const livePages = ['/', '/products/', '/products/restock-desk/', '/products/social-seller-ecommerce-os/'];
for (const page of livePages) {
  const html = await (await call(page)).body;
  /* A parked page is never offered to a buyer. The one exception is the purchase
     entry, which ships hidden and is only revealed by /assets/commerce/entry.js on a
     host that actually answers /api — so it is a link in the file and not a link on
     the published site. */
  /* The cart is part of the store now, so a published product may offer it. What
     must never be advertised from a public page is the seller's panel or a buyer's
     private pages, and a cart link may only name a product that is published. */
  const links = [...html.matchAll(/<a\b[^>]*>/gi)].map((match) => match[0]);
  const privatePages = links.filter((tag) => /href=["'][^"']*\/(admin|account|reset)\//i.test(tag));
  eq(privatePages.length, 0, `${page} does not offer the panel or a private page (${privatePages.length} links)`);
  for (const tag of links.filter((t) => /href=["'][^"']*\/cart\//i.test(t))) {
    const slug = (tag.match(/add=([a-z0-9-]+)/) || [])[1];
    if (slug) ok(publishedSlugs.includes(slug), `${page}: the cart link names a published product (${slug})`);
  }
}
const sitemap = await (await call('/sitemap.xml')).body;
for (const route of ['/cart/', '/order/', '/delivery/', '/admin/', '/account/', '/reset/']) {
  ok(!sitemap.includes(route), `sitemap does not advertise ${route}`);
}
eq((await call('/products/')).status, 200, 'the product route still serves');

/* ---------- buyer places an order ---------- */
eq((await post('/api/orders', {items: [], customer: {name: 'عميل', phone: '01000000000'}})).status, 400, 'empty cart refused over HTTP');
const forged = await post('/api/orders', {items: [{slug: 'restock-desk', qty: 1, price: 5}], customer: {name: 'عميل تجربة', phone: '01000000000'}});
eq(forged.status, 201, 'order created');
eq(forged.body.totals.total, 299, 'price came from the registry, not the request');
const ref = forged.body.reference;
const buyerToken = forged.body.buyerToken;

/* ---------- the buyer can read only their own order, and gets no link yet ---------- */
eq((await call(`/api/orders?ref=${ref}&token=nope`)).status, 404, 'wrong buyer token refused');
eq((await call(`/api/orders?ref=${ref}`)).status, 404, 'missing buyer token refused');
const mine = await call(`/api/orders?ref=${ref}&token=${buyerToken}`);
eq(mine.status, 200, 'buyer reads own order');
eq(mine.body.state, 'awaiting_payment', 'starts awaiting payment');
eq(mine.body.download, null, 'an unconfirmed order exposes no download');
eq(mine.headers.get('cache-control'), 'no-store, max-age=0', 'the buyer read is uncacheable');

/* ---------- the buyer cannot confirm or mint links ---------- */
eq((await post('/api/admin/confirm', {reference: ref})).status, 401, 'confirm refused without passphrase');
eq((await post('/api/admin/delivery', {reference: ref})).status, 401, 'issue refused without passphrase');
eq((await post('/api/admin/confirm', {reference: ref}, {'x-seller-passphrase': 'wrong'})).status, 401, 'wrong passphrase refused');
eq((await call('/api/admin/orders')).status, 401, 'order list refused without passphrase');
eq((await post('/api/admin/delivery', {reference: ref}, seller)).status, 409, 'link refused before payment');

/* ---------- confirming payment gives the buyer a working download ---------- */
const list = await call('/api/admin/orders', {headers: seller});
eq(list.body.count, 1, 'seller sees the order');
const confirmed = await post('/api/admin/confirm', {reference: ref}, seller);
eq(confirmed.status, 200, 'seller confirms');
eq(confirmed.body.state, 'paid', 'order is paid');
eq(confirmed.body.download.ready, false, 'the link exists but the file is not uploaded yet');
/* A lost response must not tell the seller the payment failed: the repeat is the
   same success, with the same link, and the order is still paid once. */
const twice = await post('/api/admin/confirm', {reference: ref}, seller);
eq(twice.status, 200, 'confirming twice answers 200');
eq(twice.body.alreadyConfirmed, true, 'and says it was already confirmed');
eq(twice.body.download.link, confirmed.body.download.link, 'with the same link the buyer already holds');

const afterPay = await call(`/api/orders?ref=${ref}&token=${buyerToken}`);
eq(afterPay.body.download.ready, false, 'the buyer sees the link and that the file is being prepared');
ok(afterPay.body.download.page.includes('/delivery/?ref='), 'the buyer link is the delivery page');

/* ---------- upload the package: the buyer link becomes live ---------- */
const uploaded = await fetch(`${base}/api/admin/upload?ref=${ref}`, {method: 'PUT', headers: {...seller, 'content-type': 'application/zip'}, body: Buffer.from('ZIP-BYTES')});
eq(uploaded.status, 200, 'seller uploads the package');
eq((await uploaded.json()).ready, true, 'upload reports ready');
eq((await call(`/api/admin/upload?ref=${ref}`, {headers: seller})).body.size, 9, 'file status reports the size');
const ready = await call(`/api/orders?ref=${ref}&token=${buyerToken}`);
eq(ready.body.download.ready, true, 'the same buyer link is now ready with no extra step');

const file = await fetch(ready.body.download.link);
eq(file.status, 200, 'link downloads');
eq(await file.text(), 'ZIP-BYTES', 'download returns the uploaded bytes');
eq((await call(`/api/download?ref=DE-000000-AAAA&t=${encodeURIComponent(new URL(ready.body.download.link).searchParams.get('t'))}`)).status, 403, 'link refused for another order');
const token = new URL(ready.body.download.link).searchParams.get('t');
const tampered = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
eq((await call(`/api/download?ref=${ref}&t=${encodeURIComponent(tampered)}`)).status, 403, 'tampered link refused');
eq((await call(`/api/download?ref=${ref}&t=nonsense`)).status, 400, 'malformed link refused');
const probe = await call(`/api/download?ref=${ref}&t=${encodeURIComponent(token)}&check=1`);
eq(probe.status, 200, 'the delivery page probe works');

/* ---------- revoke, then re-issue and expire ---------- */
eq((await del('/api/admin/delivery', {reference: ref}, seller)).status, 200, 'seller revokes');
eq((await call(`/api/download?ref=${ref}&t=${encodeURIComponent(token)}`)).status, 410, 'revoked link refused');
eq((await call(`/api/orders?ref=${ref}&token=${buyerToken}`)).body.download, null, 'a revoked link disappears from the buyer page');
const second = await post('/api/admin/delivery', {reference: ref, hours: 1}, seller);
const token2 = new URL(second.body.download.page).searchParams.get('t');
const tokenId = token2.split('.')[0];
const record = JSON.parse(await env.ORDERS.get(`dl:${tokenId}`));
await env.ORDERS.put(`dl:${tokenId}`, JSON.stringify({...record, expiresAt: new Date(Date.now() - 60000).toISOString()}));
eq((await call(`/api/download?ref=${ref}&t=${encodeURIComponent(token2)}`)).status, 410, 'expired link refused');


/* ---------- the product library: one upload serves every order of the product ---------- */
const lib = await call('/api/admin/library', {headers: seller});
eq(lib.status, 200, 'the library answers the seller');
const publishedCount = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/products.json'), 'utf8')).filter((product) => product.status === 'published').length;
eq(lib.body.count, publishedCount, 'the library lists the published products');
eq((await call('/api/admin/library')).status, 401, 'the library is refused without the passphrase');
const putLib = (slug, body) => fetch(`${base}/api/admin/upload?slug=${slug}`, {method: 'PUT', headers: {...seller, 'content-type': 'application/zip'}, body: Buffer.from(body)});
eq((await putLib('restock-desk', 'PRODUCT-ZIP')).status, 200, 'one product upload');
const libReady = await call('/api/admin/library', {headers: seller});
eq(libReady.body.ready, 1, 'the library reports the product as ready');

const madeA = await (await post('/api/orders', {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل أ', phone: '01000000011'}})).body;
const madeB = await (await post('/api/orders', {items: [{slug: 'restock-desk', qty: 2}], customer: {name: 'عميل ب', phone: '01000000012'}})).body;
await post('/api/admin/confirm', {reference: madeA.reference}, seller);
await post('/api/admin/confirm', {reference: madeB.reference}, seller);
for (const [made, label] of [[madeA, 'first'], [madeB, 'second']]) {
  const read = await call(`/api/orders?ref=${made.reference}&token=${made.buyerToken}`);
  eq(read.body.download.ready, true, `${label} order is ready with no per-order upload`);
  eq(read.body.download.source, 'product', `${label} order uses the product library`);
  const bytes = await (await fetch(read.body.download.link)).text();
  eq(bytes, 'PRODUCT-ZIP', `${label} order downloads the product package`);
}

/* ---------- unknown order, and a missing file binding ---------- */
eq((await call(`/api/orders?ref=DE-000000-ZZZZ&token=${buyerToken}`)).status, 404, 'unknown order refused');
const empty = createServer({SELLER_PASSPHRASE: PASS});
empty.env.FILES = null;
const bare = await (async () => {
  const s = empty.server;
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  const port = s.address().port;
  const made = await (await fetch(`http://127.0.0.1:${port}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل تجربة', phone: '01000000000'}})})).json();
  const conf = await (await fetch(`http://127.0.0.1:${port}/api/admin/confirm`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': PASS}, body: JSON.stringify({reference: made.reference})})).json();
  // A deployment with no file store at all (no R2 and no KV) must say so instead of
  // pretending. With KV present the package lives there, which kv-files-qa covers.
  empty.env.FILES = null;
  empty.env.ORDERS = null;
  const out = await fetch(`http://127.0.0.1:${port}${new URL(conf.download.link).pathname}${new URL(conf.download.link).search}`);
  const up = await fetch(`http://127.0.0.1:${port}/api/admin/upload?ref=${made.reference}`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'x'});
  s.close();
  return {download: out.status, upload: up.status};
})();
eq(bare.download, 503, 'with no file store at all the download is refused, not faked');
eq(bare.upload, 503, 'with no file store at all the upload is refused');

server.close();
console.log(`PASS ${checks} end-to-end HTTP checks: no page depends on the API, order create, buyer read, seller gate, confirm-and-mint, upload, download, wrong order, tampered, revoked, expired, missing binding, product library reuse`);
