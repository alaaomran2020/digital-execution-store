// Managing digital products, customers and the orders export from the panel.
import assert from 'node:assert/strict';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PORT = 5800 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'manage-pass';
const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'manage-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const call = async (path, {method = 'GET', body, passphrase, raw = false} = {}) => {
  const response = await fetch(BASE + path, {method, headers: {'content-type': 'application/json', ...(passphrase ? {'x-seller-passphrase': passphrase} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await response.text();
  if (raw) return {status: response.status, text, headers: response.headers};
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return {status: response.status, body: parsed, headers: response.headers};
};

/* ---------- products ---------- */
eq((await call('/api/admin/products')).status, 401, 'the product list is seller-only');
eq((await call('/api/admin/products', {method: 'PUT', body: {slug: 'restock-desk', available: false}})).status, 401, 'switching a product is seller-only');

let res = await call('/api/admin/products', {passphrase: PASS});
eq(res.status, 200, 'the seller reads the product list');
const published = JSON.parse((await import('node:fs')).readFileSync('data/products.json', 'utf8')).filter((p) => p.status === 'published');
eq(res.body.count, published.length, 'it lists every published product');
const restock = res.body.products.find((row) => row.slug === 'restock-desk');
ok(restock, 'a known product is in the list');
eq(restock.file.ready, false, 'no file uploaded yet');
eq(restock.available, true, 'and it is available');
ok(!('password' in restock) && !('customer' in restock), 'the row carries nothing private');

await fetch(`${BASE}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'PKG'});
res = await call('/api/admin/products', {passphrase: PASS});
eq(res.body.products.find((row) => row.slug === 'restock-desk').file.ready, true, 'after the upload the file shows as ready');

res = await call('/api/admin/products', {method: 'PUT', body: {slug: 'nope', available: false}, passphrase: PASS});
eq(res.status, 404, 'an unknown slug is refused');
res = await call('/api/admin/products', {method: 'PUT', body: {slug: 'Bad Slug', available: false}, passphrase: PASS});
eq(res.status, 400, 'a malformed slug is refused');

/* ---------- switching a product off actually stops orders ---------- */
res = await call('/api/admin/products', {method: 'PUT', body: {slug: 'restock-desk', available: false, note: 'مراجعة'}, passphrase: PASS});
eq(res.status, 200, 'the seller switches a product off');
eq(res.body.available, false, 'and the answer says so');
let order = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل', phone: '01000000001'}}});
eq(order.status, 409, 'an order for that product is refused');
ok(String(order.body.error).includes('مش متاح'), 'with a message a buyer can act on');
order = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'freelancer-business-os', qty: 1}], customer: {name: 'عميل', phone: '01000000001'}}});
eq(order.status, 201, 'another product still orders fine');
res = await call('/api/admin/products', {passphrase: PASS});
eq(res.body.products.find((row) => row.slug === 'restock-desk').offReason, 'مراجعة', 'the panel keeps the reason');
res = await call('/api/admin/products', {method: 'PUT', body: {slug: 'restock-desk', available: true}, passphrase: PASS});
eq(res.body.available, true, 'switching it back on works');
order = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل', phone: '01000000001'}}});
eq(order.status, 201, 'and ordering works again');

/* ---------- customers ---------- */
eq((await call('/api/admin/customers')).status, 401, 'the customer list is seller-only');
const email = `customer${Date.now()}@example.com`;
const password = 'Goodpass123';
await call('/api/auth/register', {method: 'POST', body: {email, password, name: 'عميل مسجل'}});
await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل مسجل', phone: '01000000002', email}}});
await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'زائر بلا بريد', phone: '01000000003'}}});
res = await call('/api/admin/customers', {passphrase: PASS});
eq(res.status, 200, 'the seller reads the customer list');
const registered = res.body.customers.find((row) => row.email === email);
eq(registered.hasAccount, true, 'a registered buyer is marked as an account');
eq(registered.orders, 1, 'with the number of orders');
const guest = res.body.customers.find((row) => row.phone === '01000000003');
ok(guest && guest.hasAccount === false, 'a buyer with no account still appears, marked as a guest');
ok(!JSON.stringify(res.body).toLowerCase().includes('password'), 'no password field or hash is in the customer list');
ok(!JSON.stringify(res.body).includes('pbkdf2'), 'and no hashing record either');
res = await call('/api/admin/customers?q=' + encodeURIComponent(email), {passphrase: PASS});
eq(res.body.count, 1, 'the search narrows to one row');

/* ---------- CSV export ---------- */
eq((await call('/api/admin/export')).status, 401, 'the export is seller-only');
const csvBytes = new Uint8Array(await (await fetch(`${BASE}/api/admin/export`, {headers: {'x-seller-passphrase': PASS}})).arrayBuffer());
const csv = await call('/api/admin/export', {passphrase: PASS, raw: true});
eq(csv.status, 200, 'the seller gets the file');
ok(csv.headers.get('content-type').includes('text/csv'), 'it is served as CSV');
ok(/attachment; filename="orders-/.test(csv.headers.get('content-disposition') || ''), 'as a download');
eq([...csvBytes.slice(0, 3)].join(','), '239,187,191', 'the file starts with a UTF-8 BOM so Excel reads the Arabic');
const rows = csv.text.replace(/^\uFEFF/, '').trim().split('\r\n');
ok(rows[0].includes('رقم الطلب'), 'the header names the columns');
ok(rows.length >= 4, 'every order is a row');
ok(rows.slice(1).every((row) => /DE-\d{6}-/.test(row)), 'each row carries its reference');

// a name with a comma, a quote and a formula-looking value must not break the file
const tricky = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'شركة, "النور" =x', phone: '01000000004'}}});
eq(tricky.status, 201, 'an order with awkward text is accepted');
const csv2 = await call('/api/admin/export', {passphrase: PASS, raw: true});
ok(csv2.text.includes('"شركة, ""النور"" =x"'), 'commas and quotes are escaped properly');
const injected = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: '=HYPERLINK("http://x","اضغط")', phone: '01000000005'}}});
eq(injected.status, 201, 'an order whose name starts with = is accepted');
const csv3 = await call('/api/admin/export', {passphrase: PASS, raw: true});
ok(csv3.text.includes("'=HYPERLINK"), 'a value that starts like a formula is prefixed so Excel treats it as text');

console.log(`PASS ${checks} admin management checks: seller gates, product list with file state, switching a product off blocks orders, customer list without any password data, CSV with BOM, escaping and formula protection`);
server.close();
