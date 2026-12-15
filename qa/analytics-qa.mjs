// The measurement system, end to end: what the browser may send, what the
// collector stores, and what the KPI sheet refuses to invent.
//
// Three parts:
//   1. /api/track      — refuses anything but a small same-origin JSON batch,
//                        drops anything that looks like personal data, and never
//                        writes to KV.
//   2. /api/admin/*    — metrics and cost inputs, with every number either
//                        counted or marked unavailable.
//   3. the client      — runs in a child process per scenario, because the module
//                        caches its config for the life of a page.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const near = (actual, expected, message) => { assert.ok(Math.abs(Number(actual) - Number(expected)) < 0.005, `${message} (got ${actual}, expected ${expected})`); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const root = process.cwd();
const PORT = 5700 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'metrics-pass';

/* ---------- 1. the committed config sends nothing ---------- */
const shipped = JSON.parse(fs.readFileSync(path.join(root, 'data/analytics-config.json'), 'utf8'));
/* The owner turned the first-party collector on (no cookies, no third party);
   what must stay off is every third-party sink, and the collector must point at
   our own endpoint. */
eq(shipped.firstParty.enabled, true, 'the committed config turns the first-party sink on');
eq(shipped.firstParty.endpoint, '/api/track', 'and points it at our own collector');
eq(shipped.ga4.enabled, false, 'and the GA4 sink off');
eq(shipped.meta.enabled, false, 'and the Meta sink off');

/* ---------- 2. the collector ---------- */
const analytics = {points: [], writeDataPoint(point) { this.points.push(point); }};
const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'metrics-secret', ANALYTICS: analytics});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const call = async (path, {method = 'GET', body, headers = {}, passphrase} = {}) => {
  const response = await fetch(BASE + path, {
    method,
    headers: {'content-type': 'application/json', ...(passphrase ? {'x-seller-passphrase': passphrase} : {}), ...headers},
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return {status: response.status, headers: response.headers, body: parsed};
};

let res = await call('/api/track');
eq(res.status, 405, 'the collector answers GET with 405');

res = await call('/api/track', {method: 'POST', headers: {'content-type': 'text/plain'}, body: '{}'});
eq(res.status, 415, 'a non-JSON body is refused');

res = await call('/api/track', {method: 'POST', body: {events: [{event: 'product_view'}]}, headers: {origin: 'https://evil.example'}});
eq(res.status, 403, 'another origin cannot post events');

res = await call('/api/track', {method: 'POST', body: {events: Array.from({length: 21}, () => ({event: 'product_view'}))}});
eq(res.status, 413, 'a batch larger than twenty events is refused');

res = await call('/api/track', {method: 'POST', body: {events: [{event: 'NOT A NAME'}]}});
eq(res.status, 400, 'an event without a valid name is refused');

analytics.points.length = 0;
res = await call('/api/track', {method: 'POST', body: {events: [
  {event: 'product_view', product_slug: 'restock-desk', path: '/products/restock-desk/', source: 'product_page', label: 'buyer@example.com', session_id: 'abc'},
  {event: 'checkout_view', value: 299, source: 'cart', label: '01011673107', order_state: 'awaiting_payment'},
]}});
eq(res.status, 204, 'a valid batch is accepted');
eq(res.headers.get('x-de-track'), 'recorded', 'and the collector says it recorded it');
eq(analytics.points.length, 2, 'two events become two data points');
eq(analytics.points[0].indexes[0], 'product_view', 'the event name is the index');
eq(analytics.points[0].blobs[2], 'restock-desk', 'the product slug is kept');
ok(!analytics.points[0].blobs.includes('buyer@example.com'), 'an email address never reaches storage');
ok(!analytics.points[1].blobs.includes('01011673107'), 'a phone number never reaches storage');
eq(analytics.points[1].doubles[0], 299, 'a value is kept as a number');

const {server: plainServer, env: plainEnv} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'plain-secret'});
const PLAIN_PORT = PORT + 1;
const PLAIN = `http://127.0.0.1:${PLAIN_PORT}`;
await new Promise((resolve) => plainServer.listen(PLAIN_PORT, '127.0.0.1', resolve));
const plain = await fetch(`${PLAIN}/api/track`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({events: [{event: 'product_view'}]})});
eq(plain.status, 204, 'with no analytics binding the collector still answers 204');
/* The local harness always binds ORDERS, so the fallback that runs is the
   aggregated KV one; it must say where the event went and keep one record a day,
   never one key per event. */
ok(String(plain.headers.get('x-de-track') || '').startsWith('recorded-kv:'), `and says where it went (${plain.headers.get('x-de-track')})`);
const trackKeys = [...plainEnv.ORDERS.store.keys()].filter((key) => key.startsWith('trk:') || key.startsWith('evt:'));
eq(trackKeys.filter((key) => key.startsWith('evt:')).length, 0, 'no per-event key was written');
eq(trackKeys.filter((key) => key.startsWith('trk:')).length, 1, 'one aggregated record for the day');
plainServer.close();

/* ---------- 3. the KPI sheet ---------- */
res = await call('/api/admin/metrics');
eq(res.status, 401, 'the KPI sheet is seller-only');

res = await call('/api/admin/metrics', {passphrase: PASS});
eq(res.status, 200, 'the seller reads it');
eq(res.body.orders.created, 0, 'a fresh store has no orders');
eq(res.body.revenue.value, 0, 'and no revenue');
eq(res.body.revenue.status, 'measured', 'zero revenue is a measured zero, not an unknown');
eq(res.body.aov.status, 'unavailable', 'average order value is unavailable with no paid order');
eq(res.body.conversionRate.status, 'unavailable', 'conversion rate is unavailable without unique visitors');
eq(res.body.netProfit.status, 'unavailable', 'net profit is unavailable without recorded costs');
ok(res.body.netProfit.needs.length > 0, 'and it names the inputs it needs');
eq(res.body.analytics.collectorConfigured, true, 'the sheet reports that the collector is configured');

res = await call('/api/admin/metrics?from=2026-13-01&to=2026-12-01', {passphrase: PASS});
eq(res.status, 400, 'a broken period is refused');

const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
const place = (slug, qty, email) => call('/api/orders', {method: 'POST', body: {items: [{slug, qty}], customer: {name: 'عميل', phone: '01000000001', email}}});
/* Three different published products: the same cart from the same person inside
   ten minutes is answered with the first order (the duplicate window), so the
   fixture has to be three distinct orders. */
const first = await place('restock-desk', 1, 'one@example.com');
const second = await place('freelancer-business-os', 1, 'two@example.com');
const unpaid = await place('social-seller-ecommerce-os', 1, 'three@example.com');
for (const reference of [first.body.reference, second.body.reference]) {
  await call('/api/admin/confirm', {method: 'POST', body: {reference}, passphrase: PASS});
}

res = await call(`/api/admin/metrics?from=${today}&to=${today}`, {passphrase: PASS});
eq(res.body.orders.created, 3, 'three orders were created');
eq(res.body.orders.paid, 2, 'two are paid');
eq(res.body.revenue.value, 598, 'revenue counts only the paid orders');
near(res.body.aov.value, 299, 'average order value is revenue divided by paid orders');
near(res.body.orderToPaidRate.value, (2 / 3) * 100, 'the order-to-paid rate is paid orders over orders created');
eq(res.body.customers.newPaying, 2, 'two new paying customers');
eq(res.body.conversionRate.status, 'unavailable', 'conversion rate stays unavailable: no visitor number exists');
eq(res.body.netProfit.status, 'unavailable', 'net profit stays unavailable until costs are recorded');

res = await call('/api/admin/costs', {method: 'PUT', passphrase: PASS, body: {month, adSpend: 100, paymentFees: 6, operatingCosts: 40, cogs: 0, refunds: 0}});
eq(res.status, 200, 'the seller records the month costs');

res = await call('/api/admin/costs', {method: 'PUT', passphrase: PASS, body: {month: '2026-13', adSpend: 1, paymentFees: 0, operatingCosts: 0, cogs: 0, refunds: 0}});
eq(res.status, 400, 'a month that does not exist is refused');

res = await call('/api/admin/costs', {method: 'PUT', passphrase: PASS, body: {month, adSpend: -1, paymentFees: 0, operatingCosts: 0, cogs: 0, refunds: 0}});
eq(res.status, 400, 'a negative cost is refused');

res = await call(`/api/admin/metrics?from=${today}&to=${today}`, {passphrase: PASS});
near(res.body.adSpend.value, 100, 'recorded ad spend is reported');
near(res.body.cac.value, 50, 'CAC is ad spend divided by new paying customers');
near(res.body.grossProfit.value, 598, 'gross profit is revenue minus refunds minus cost of goods');
near(res.body.netProfit.value, 598 - 0 - 6 - 100 - 40, 'net profit is revenue minus refunds, fees, ads and operating costs');
eq(res.body.costs.partial, false, 'the period is covered by recorded costs');

res = await call(`/api/admin/metrics?from=2026-01-01&to=${today}`, {passphrase: PASS});
eq(res.body.costs.partial, true, 'a period with an unrecorded month is flagged as partial');
eq(res.body.netProfit.status, 'unavailable', 'and net profit is unavailable rather than understated');

/* ---------- 4. the browser module, one child process per scenario ---------- */
const CLIENT = `
const calls = [];
globalThis.location = new URL('https://digital-execution.cc/products/restock-desk/?utm_source=facebook&utm_medium=organic&utm_campaign=launch');
globalThis.document = {referrer: 'https://www.google.com/', addEventListener() {}, visibilityState: 'visible'};
const store = new Map();
globalThis.sessionStorage = {getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k)};
// Node 22 exposes navigator as a getter-only global, so the test replaces it.
Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {
  doNotTrack: __DNT__,
  sendBeacon(url, body) { calls.push({url, blob: body}); return true; },
}});
globalThis.fetch = async (url, options) => {
  if (String(url).endsWith('/data/analytics-config.json')) return {ok: true, json: async () => (__CONFIG__)};
  calls.push({url: String(url), options});
  return {ok: true, json: async () => ({})};
};
const m = await import('${path.join(root, 'assets/analytics/measure.js')}');
const built = m.buildEnvelope('product_view', {product_slug: 'restock-desk', source: 'product_page', label: 'a@b.com', price: 299});
const phone = m.buildEnvelope('product_view', {product_slug: 'restock-desk', label: 'سارة ٠١٠١٢٣٤٥٦٧٨'});
const bad = m.buildEnvelope('Product View!', {});
m.emit(built);
await m.flush();
// sendBeacon takes a Blob; read it back here so the test can inspect the body.
for (const entry of calls) { if (entry.blob) { entry.body = await entry.blob.text(); delete entry.blob; } }
console.log(JSON.stringify({built, phone, bad, calls}));
`;

const runClient = (config, doNotTrack) => {
  const file = path.join(os.tmpdir(), `de-measure-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  const script = CLIENT
    .replace('__CONFIG__', JSON.stringify(config))
    .replace('__DNT__', JSON.stringify(doNotTrack));
  fs.writeFileSync(file, script);
  try {
    return JSON.parse(execFileSync(process.execPath, [file], {encoding: 'utf8'}).trim());
  } finally {
    fs.unlinkSync(file);
  }
};

const enabled = {firstParty: {enabled: true, endpoint: '/api/track'}, ga4: {enabled: false}, meta: {enabled: false}};
const off = {firstParty: {enabled: false, endpoint: '/api/track'}, ga4: {enabled: false}, meta: {enabled: false}};

let client = runClient(off, null);
eq(client.calls.length, 0, 'with the sink off, nothing leaves the browser');
eq(client.built.event, 'product_view', 'the envelope carries the event name');
eq(client.built.product_slug, 'restock-desk', 'and the product');
eq(client.built.funnel_stage, 'product_view', 'and the funnel stage');
eq(client.built.utm_source, 'facebook', 'and the campaign source from the URL');
eq(client.built.label, undefined, 'an email in a label is dropped, not masked');
eq(client.phone.label, undefined, 'an Arabic-digit phone number in a label is dropped too');
eq(client.bad, null, 'an invalid event name builds no envelope');

client = runClient(enabled, null);
eq(client.calls.length, 1, 'with the sink on, one batch is sent');
eq(client.calls[0].url, '/api/track', 'to the first-party endpoint');
const sent = JSON.parse(client.calls[0].body);
eq(sent.events.length, 1, 'the batch holds the queued event');
eq(sent.events[0].product_slug, 'restock-desk', 'and the event that was queued');
ok(!JSON.stringify(sent).includes('a@b.com'), 'the batch carries no email address');

client = runClient(enabled, '1');
eq(client.calls.length, 0, 'Do Not Track turns the network sink off');

/* ---------- 5. the pages that produce the funnel events still do ---------- */
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
// The page scripts moved into their own files for the CSP; the events are the same.
const cart = read('assets/commerce/pages/cart.js');
for (const event of ['add_to_cart', 'checkout_view', 'checkout_submit', 'order_created', 'order_create_failed']) {
  ok(cart.includes(`track('${event}'`), `the cart page still emits ${event}`);
}
const order = read('assets/commerce/pages/order.js');
for (const event of ['order_view', 'payment_instructions_view', 'download_click', 'whatsapp_handoff_click']) {
  ok(order.includes(`track('${event}'`), `the order page still emits ${event}`);
}
const delivery = read('assets/commerce/pages/delivery.js');
for (const event of ['delivery_view', 'download_click', 'delivery_link_rejected']) {
  ok(delivery.includes(`track('${event}'`), `the delivery page still emits ${event}`);
}
ok(read('script.js').includes('/assets/analytics/measure.js'), 'the site script forwards its events to the same module');

server.close();
console.log(`PASS ${checks} analytics checks: collector refuses bad batches and stores no personal data, KPI sheet counts only real orders and marks the rest unavailable, browser sends nothing until a sink is switched on`);
