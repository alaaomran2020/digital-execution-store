/* Server side of the store: one order store, one payment boundary, one place that
   mints delivery links. Everything a client sends is treated as a claim and is
   validated here against the registry the site itself serves.

   Bindings this code expects (Cloudflare Pages → Settings → Functions):
     ORDERS            KV namespace that holds orders and delivery tokens
     SELLER_PASSPHRASE environment variable: the seller's gate for admin calls
     DOWNLOAD_SECRET   environment variable: signs delivery tokens
     FILES             optional R2 bucket that holds the deliverable files
     ASSETS            built in: lets the function read /data/products.json   */

import {STATES, canTransition, computeTotals, makeReference} from '../../assets/commerce/commerce.js';

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers}});
export const fail = (message, status = 400) => json({error: message}, status);
export {json};

const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const sha256 = async (text) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const randomToken = (bytes = 24) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

/* ---------- catalogue: the price always comes from the registry ---------- */
export async function loadCatalogue(env, request) {
  const url = new URL('/data/products.json', request.url);
  const response = await env.ASSETS.fetch(new Request(url.toString()));
  if (!response.ok) throw new Error('catalogue unavailable');
  const rows = await response.json();
  const map = new Map();
  for (const row of rows) {
    if (row?.status === 'published' && row.product_url === `products/${row.slug}/`) map.set(row.slug, row);
  }
  return map;
}

export function validateCart(rawItems, catalogue) {
  if (!Array.isArray(rawItems) || !rawItems.length) return {error: 'empty cart'};
  if (rawItems.length > 10) return {error: 'too many lines'};
  const items = [];
  for (const raw of rawItems) {
    const product = catalogue.get(String(raw?.slug || ''));
    if (!product) return {error: `unknown product: ${raw?.slug}`};
    const qty = Math.max(1, Math.min(20, Number(raw?.qty) || 1));
    items.push({slug: product.slug, name: product.name, price: Number(product.price), qty});
  }
  return {items};
}

export function validateCustomer(raw) {
  const name = String(raw?.name || '').trim();
  const phone = String(raw?.phone || '').replace(/\s/g, '');
  const email = String(raw?.email || '').trim();
  if (name.length < 3 || name.length > 80) return {error: 'invalid name'};
  if (!/^0?1[0-9]{8,10}$/.test(phone)) return {error: 'invalid phone'};
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return {error: 'invalid email'};
  return {customer: {name, phone, email}};
}

/* ---------- orders ---------- */
export const orderKey = (reference) => `order:${reference}`;
export const buyerKey = (hash) => `buyer:${hash}`;

export async function readOrder(env, reference) {
  const raw = await env.ORDERS.get(orderKey(reference));
  return raw ? JSON.parse(raw) : null;
}
export async function writeOrder(env, order) {
  await env.ORDERS.put(orderKey(order.reference), JSON.stringify(order));
  return order;
}

export async function createOrder(env, {items, customer}) {
  const totals = computeTotals(items);
  const now = new Date();
  let reference = makeReference(now);
  for (let i = 0; i < 5 && (await env.ORDERS.get(orderKey(reference))); i += 1) reference = makeReference(now);
  const buyerToken = randomToken(24);
  const order = {
    schema: 1,
    reference,
    state: 'awaiting_payment',
    createdAt: now.toISOString(),
    items,
    totals,
    customer,
    payment: {method: 'Vodafone Cash', number: '01011673107', note: reference, confirmedBy: null, confirmedAt: null},
    delivery: {tokenId: null, token: null, issuedAt: null, expiresAt: null, revokedAt: null},
    history: [{state: 'draft', at: now.toISOString(), actor: 'buyer'}, {state: 'awaiting_payment', at: now.toISOString(), actor: 'buyer'}],
  };
  await writeOrder(env, order);
  await env.ORDERS.put(buyerKey(await sha256(buyerToken)), reference);
  return {order, buyerToken};
}

export async function orderForBuyer(env, reference, buyerToken) {
  if (!reference || !buyerToken) return null;
  const mapped = await env.ORDERS.get(buyerKey(await sha256(buyerToken)));
  if (mapped !== reference) return null;
  return readOrder(env, reference);
}

/* ---------- seller gate ---------- */
export function sellerGate(request, env) {
  const supplied = request.headers.get('x-seller-passphrase') || '';
  const expected = env.SELLER_PASSPHRASE || '';
  if (!expected) return {ok: false, status: 503, message: 'seller passphrase is not configured'};
  // Constant-time-ish compare: same length and no early exit on the first byte.
  if (supplied.length !== expected.length) return {ok: false, status: 401, message: 'unauthorised'};
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return {ok: false, status: 401, message: 'unauthorised'};
  return {ok: true};
}

/* ---------- the seller gate with a brute-force counter ----------
   The passphrase is still the only thing that lets a caller in. The counter is a
   second wall: a wrong passphrase is counted per client and account-wide, and a
   caller over the limit is refused before the comparison runs, so guessing costs
   nothing but is also pointless.
   Two deliberate choices:
     - A counter that cannot be read or written never locks the seller out. KV is
       the same store the panel needs anyway, and a bucket that failed to read is
       not evidence of an attack. The passphrase alone still decides.
     - A 503 (no passphrase configured) is not counted as a wrong guess: that is
       a deployment mistake, not an attempt. */
const ADMIN_WINDOW_SECONDS = 900;
const ADMIN_LIMIT_CLIENT = 10;
const ADMIN_LIMIT_ALL = 60;
const adminClient = (request) => String(request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim() || 'unknown';
const attemptsKey = (bucket) => `rladmin:${bucket}`;

async function readAttempts(env, bucket) {
  const raw = await env.ORDERS.get(attemptsKey(bucket));
  if (!raw) return 0;
  try {
    const record = JSON.parse(raw);
    return Date.now() > Number(record.resetAt || 0) ? 0 : Number(record.count || 0);
  } catch { return 0; }
}

async function noteAttempt(env, bucket) {
  let record = {count: 0, resetAt: Date.now() + ADMIN_WINDOW_SECONDS * 1000};
  const raw = await env.ORDERS.get(attemptsKey(bucket));
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Date.now() <= Number(parsed.resetAt || 0)) record = {count: Number(parsed.count || 0), resetAt: Number(parsed.resetAt)};
    } catch { /* a corrupt bucket starts again */ }
  }
  record.count += 1;
  await env.ORDERS.put(attemptsKey(bucket), JSON.stringify(record), {expirationTtl: ADMIN_WINDOW_SECONDS});
}

export async function adminGate(env, request) {
  const buckets = [`client:${adminClient(request)}`, 'all'];
  if (env.ORDERS) {
    try {
      const [perClient, account] = await Promise.all(buckets.map((bucket) => readAttempts(env, bucket)));
      if (perClient >= ADMIN_LIMIT_CLIENT || account >= ADMIN_LIMIT_ALL) {
        return {ok: false, status: 429, message: 'محاولات كتير على لوحة التحكم. جرّب بعد ربع ساعة'};
      }
    } catch { /* the counter is a second wall; the passphrase still decides */ }
  }
  const gate = sellerGate(request, env);
  if (!gate.ok && gate.status === 401 && env.ORDERS) {
    await Promise.all(buckets.map((bucket) => noteAttempt(env, bucket))).catch(() => {});
  }
  return gate;
}

/* ---------- the file that belongs to an order ----------
   Two places, checked in this order:
     1. <reference>/package.zip   a copy made for this one order (custom work)
     2. products/<slug>/package.zip  the product's own file, uploaded once and
        reused for every order of that product
   A multi-product order has no single product file, so it needs its own copy. */
export const fileKey = (reference) => `${reference}/package.zip`;
export const productFileKey = (slug) => `products/${slug}/package.zip`;

const headOf = async (env, key) => {
  if (!env.FILES) return null;
  try { return await env.FILES.head(key); } catch { return null; }
};

export function orderSlugs(order) {
  const slugs = [...new Set((order?.items || []).map((item) => String(item.slug || '')).filter(Boolean))];
  return slugs;
}

export async function resolveFile(env, order) {
  if (!env.FILES) return {ready: false, reason: 'file storage is not configured'};
  const own = await headOf(env, fileKey(order.reference));
  if (own) return {ready: true, source: 'order', key: fileKey(order.reference), size: own.size ?? null, uploaded: own.uploaded?.toISOString?.() || null};
  const slugs = orderSlugs(order);
  if (slugs.length !== 1) return {ready: false, reason: slugs.length ? 'multi-product order needs its own file' : 'no product in this order', source: null};
  const key = productFileKey(slugs[0]);
  const product = await headOf(env, key);
  if (product) return {ready: true, source: 'product', slug: slugs[0], key, size: product.size ?? null, uploaded: product.uploaded?.toISOString?.() || null};
  return {ready: false, reason: 'no file for this product yet', source: null, slug: slugs[0]};
}

// Kept for callers that only have a reference (upload status, older tests).
export async function fileState(env, reference) {
  const order = await readOrder(env, reference);
  if (!order) return {ready: false, reason: 'not found'};
  return resolveFile(env, order);
}

export async function putFile(env, reference, body, contentType = 'application/zip') {
  if (!env.FILES) return {error: 'file storage is not configured', status: 503};
  const order = await readOrder(env, reference);
  if (!order) return {error: 'not found', status: 404};
  await env.FILES.put(fileKey(reference), body, {httpMetadata: {contentType}});
  return {key: fileKey(reference), state: await resolveFile(env, order)};
}

export async function putProductFile(env, slug, body, contentType = 'application/zip') {
  if (!env.FILES) return {error: 'file storage is not configured', status: 503};
  if (!/^[a-z0-9-]{2,80}$/.test(String(slug || ''))) return {error: 'invalid slug', status: 400};
  const key = productFileKey(slug);
  await env.FILES.put(key, body, {httpMetadata: {contentType}});
  const head = await headOf(env, key);
  return {key, ready: Boolean(head), size: head?.size ?? null};
}

export async function libraryState(env, catalogue) {
  const rows = [];
  for (const [slug, product] of catalogue) {
    const head = await headOf(env, productFileKey(slug));
    rows.push({slug, name: product.name, price: Number(product.price), ready: Boolean(head), size: head?.size ?? null, uploaded: head?.uploaded?.toISOString?.() || null});
  }
  rows.sort((a, b) => Number(b.ready) - Number(a.ready) || a.name.localeCompare(b.name, 'ar'));
  return rows;
}

/* ---------- download counter (real downloads only) ---------- */
const statKey = (slug) => `stats:${slug}`;

export async function readStat(env, slug) {
  if (!env.ORDERS) return 0;
  const raw = await env.ORDERS.get(statKey(slug));
  return Number(raw || 0) || 0;
}

// Called once per completed download, per product in the order. Nothing seeds it.
// Counting is bookkeeping, never a gate: the buyer already paid for this file, so
// a counter that cannot be written reports the failure and stops there. One
// product's failed write must not lose the others either.
export async function bumpStats(env, slugs) {
  if (!env.ORDERS) return {ok: false, reason: 'kv not configured', failed: []};
  const failed = [];
  for (const slug of new Set(slugs)) {
    if (!slug) continue;
    try {
      const next = (await readStat(env, slug)) + 1;
      await env.ORDERS.put(statKey(slug), String(next));
    } catch { failed.push(slug); }
  }
  return {ok: failed.length === 0, failed};
}

/* ---------- delivery tokens ---------- */
const signKey = async (secret) => crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
const clampHours = (hours) => Math.max(1, Math.min(720, Number(hours) || 72));

async function mintDelivery(env, order, hours) {
  if (!env.DOWNLOAD_SECRET) return {error: 'download secret is not configured', status: 503};
  const tokenId = randomToken(18);
  const expiresAt = new Date(Date.now() + clampHours(hours) * 3600e3).toISOString();
  const record = {reference: order.reference, expiresAt, revokedAt: null, createdAt: new Date().toISOString()};
  await env.ORDERS.put(`dl:${tokenId}`, JSON.stringify(record), {expiration: Math.floor(Date.parse(expiresAt) / 1000)});
  const signature = await crypto.subtle.sign('HMAC', await signKey(env.DOWNLOAD_SECRET), enc.encode(`${tokenId}.${order.reference}`));
  return {tokenId, token: `${tokenId}.${b64url(signature)}`, expiresAt};
}

/* ---------- state changes ---------- */
// Confirming payment also mints the buyer's link, so the buyer's own order page
// has a download the moment payment is confirmed — no extra step for the seller.
export async function confirmPayment(env, reference, hours) {
  const order = await readOrder(env, reference);
  if (!order) return {error: 'not found', status: 404};
  if (!canTransition(order.state, 'paid')) return {error: `cannot pay from ${order.state}`, status: 409};
  const now = new Date().toISOString();
  let next = {...order, state: 'paid', payment: {...order.payment, confirmedBy: 'seller', confirmedAt: now}, history: [...order.history, {state: 'paid', at: now, actor: 'seller'}]};
  const minted = await mintDelivery(env, next, hours);
  if (minted.error) {
    // Payment is still recorded; the link is missing and the reason is reported.
    await writeOrder(env, next);
    return {order: next, delivery: null, warning: minted.error};
  }
  next = {...next, delivery: {tokenId: minted.tokenId, token: minted.token, issuedAt: now, expiresAt: minted.expiresAt, revokedAt: null}};
  await writeOrder(env, next);
  return {order: next, delivery: {token: minted.token, expiresAt: minted.expiresAt}};
}

export async function issueDelivery(env, reference, hours = 72) {
  const order = await readOrder(env, reference);
  if (!order) return {error: 'not found', status: 404};
  if (order.state !== 'paid' && order.state !== 'delivered') return {error: 'order is not paid', status: 409};
  const minted = await mintDelivery(env, order, hours);
  if (minted.error) return minted;
  const now = new Date().toISOString();
  const next = {...order, state: 'delivered', delivery: {tokenId: minted.tokenId, token: minted.token, issuedAt: now, expiresAt: minted.expiresAt, revokedAt: null}, history: [...order.history, {state: 'delivered', at: now, actor: 'seller'}]};
  await writeOrder(env, next);
  return {order: next, token: minted.token, expiresAt: minted.expiresAt};
}

export async function revokeDelivery(env, reference) {
  const order = await readOrder(env, reference);
  if (!order) return {error: 'not found', status: 404};
  if (!order.delivery?.tokenId) return {error: 'no link issued', status: 409};
  const raw = await env.ORDERS.get(`dl:${order.delivery.tokenId}`);
  if (raw) {
    const record = JSON.parse(raw);
    await env.ORDERS.put(`dl:${order.delivery.tokenId}`, JSON.stringify({...record, revokedAt: new Date().toISOString()}));
  }
  const next = {...order, delivery: {...order.delivery, revokedAt: new Date().toISOString()}};
  await writeOrder(env, next);
  return {order: next};
}

export async function verifyDelivery(env, token, {reference} = {}) {
  if (!env.DOWNLOAD_SECRET) return {ok: false, status: 503, reason: 'download secret is not configured'};
  const [tokenId, signature] = String(token || '').split('.');
  if (!tokenId || !signature) return {ok: false, status: 400, reason: 'malformed'};
  const expected = await crypto.subtle.sign('HMAC', await signKey(env.DOWNLOAD_SECRET), enc.encode(`${tokenId}.${reference || ''}`));
  const raw = await env.ORDERS.get(`dl:${tokenId}`);
  if (!raw) return {ok: false, status: 404, reason: 'unknown token'};
  const record = JSON.parse(raw);
  const signatureOk = b64url(expected) === signature && record.reference === reference;
  if (!signatureOk) return {ok: false, status: 403, reason: 'bad signature or wrong order'};
  if (record.revokedAt) return {ok: false, status: 410, reason: 'revoked'};
  if (new Date(record.expiresAt).getTime() <= Date.now()) return {ok: false, status: 410, reason: 'expired'};
  return {ok: true, record};
}

/* ---------- what the buyer is allowed to see ---------- */
export const liveDelivery = (order) => {
  const delivery = order?.delivery;
  if (!delivery?.token) return null;
  if (delivery.revokedAt) return null;
  if (Date.parse(delivery.expiresAt) <= Date.now()) return null;
  return delivery;
};

export async function deliveryView(env, order, origin) {
  const delivery = liveDelivery(order);
  if (!delivery) return null;
  const state = await resolveFile(env, order);
  const ref = encodeURIComponent(order.reference);
  const token = encodeURIComponent(delivery.token);
  return {
    expiresAt: delivery.expiresAt,
    ready: state.ready,
    source: state.source || null,
    reason: state.ready ? null : state.reason || null,
    size: state.size ?? null,
    page: `${origin}/delivery/?ref=${ref}&t=${token}`,
    link: `${origin}/api/download?ref=${ref}&t=${token}`,
  };
}

export {STATES};
