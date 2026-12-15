// One suite that holds the three security fixes together, in the order a buyer
// would meet them: the headers on every API answer, the wall in front of the
// seller routes, and a paid download that survives its own counter failing.
//
// The three are covered separately (api-headers-qa, admin-gate-qa,
// download-counter-qa). This one exists because they are one promise: nothing a
// statistics write or a guesser does may stand between a buyer and a paid file.
import assert from 'node:assert/strict';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'regression-pass';
const SECRET = 'regression-secret';
const SECURITY = ['x-content-type-options', 'referrer-policy', 'x-frame-options', 'content-security-policy'];

const ROUTES = [
  ['GET', '/api/orders'], ['POST', '/api/orders'],
  ['GET', '/api/admin/orders'], ['POST', '/api/admin/confirm'],
  ['POST', '/api/admin/delivery'], ['DELETE', '/api/admin/delivery'],
  ['PUT', '/api/admin/upload'], ['GET', '/api/admin/upload'], ['GET', '/api/admin/library'],
  ['GET', '/api/stats'], ['POST', '/api/auth/register'], ['POST', '/api/auth/login'],
  ['POST', '/api/auth/logout'], ['GET', '/api/auth/me'], ['POST', '/api/auth/reset-request'],
  ['POST', '/api/auth/reset-complete'], ['POST', '/api/admin/resets'], ['GET', '/api/admin/resets'],
  ['GET', '/api/admin/summary'], ['GET', '/api/admin/products'], ['PUT', '/api/admin/products'],
  ['GET', '/api/admin/customers'], ['GET', '/api/admin/export'], ['GET', '/api/download'],
];
const ADMIN = [
  ['GET', '/api/admin/orders'], ['POST', '/api/admin/confirm'], ['POST', '/api/admin/delivery'],
  ['DELETE', '/api/admin/delivery'], ['PUT', '/api/admin/upload'], ['GET', '/api/admin/upload'],
  ['GET', '/api/admin/library'], ['POST', '/api/admin/resets'], ['GET', '/api/admin/resets'],
  ['GET', '/api/admin/summary'], ['GET', '/api/admin/products'], ['PUT', '/api/admin/products'],
  ['GET', '/api/admin/customers'], ['GET', '/api/admin/export'],
];

// Ports are handed out in increasing order and never reused inside one run: a
// closed server's port can be picked again by the OS, and a pooled keep-alive
// connection to that origin then dies with "other side closed".
let nextPort = 7000 + Math.floor(Math.random() * 300);
const listen = async (env) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const port = nextPort;
    nextPort += 1;
    const {server} = createServer(env);
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
      });
      return {server, base: `http://127.0.0.1:${port}`};
    } catch {
      try { server.close(); } catch { /* already down */ }
    }
  }
  throw new Error('no free port for the test server');
};
const call = (base, method, path, {body, headers = {}} = {}) => fetch(`${base}${path}`, {
  method, headers: {'content-type': 'application/json', ...headers}, body: body === undefined ? undefined : JSON.stringify(body),
});

/* ---------- 1. every API answer carries the headers ---------- */
{
  const {server, base} = await listen({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
  const missing = [];
  for (const [method, path] of ROUTES) {
    const response = await call(base, method, path, {body: method === 'GET' || method === 'DELETE' ? undefined : {}, headers: {'x-seller-passphrase': PASS, 'cf-connecting-ip': '10.0.0.1'}});
    for (const name of SECURITY) if (!response.headers.get(name)) missing.push(`${method} ${path} -> ${name}`);
    if (response.headers.get('cache-control') !== 'no-store') missing.push(`${method} ${path} -> cache-control`);
  }
  eq(missing.length, 0, `all ${ROUTES.length} route+method pairs carry the four headers and no-store: ${missing.slice(0, 3).join(' | ')}`);
  server.close();
}

/* ---------- 2. the seller wall holds on every admin route ---------- */
{
  // A fresh store per route, so one route's counter cannot answer for another.
  const results = [];
  for (const [method, path] of ADMIN) {
    const {server, base} = await listen({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
    const codes = [];
    for (let i = 0; i < 11; i += 1) {
      codes.push((await call(base, method, path, {body: method === 'GET' || method === 'DELETE' ? undefined : {}, headers: {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': '10.9.9.9'}})).status);
    }
    const afterLimit = await call(base, method, path, {body: method === 'GET' || method === 'DELETE' ? undefined : {}, headers: {'x-seller-passphrase': PASS, 'cf-connecting-ip': '10.9.9.9'}});
    const otherClient = await call(base, method, path, {body: method === 'GET' || method === 'DELETE' ? undefined : {}, headers: {'x-seller-passphrase': PASS, 'cf-connecting-ip': '10.8.8.8'}});
    results.push({route: `${method} ${path}`, eleventh: codes[10], firstTen: codes.slice(0, 10), afterLimit: afterLimit.status, otherClient: otherClient.status});
    server.close();
  }
  for (const row of results) {
    eq(row.firstTen.every((code) => code !== 429), true, `${row.route}: the first ten wrong passphrases are answered, not throttled`);
    eq(row.eleventh, 429, `${row.route}: the eleventh is refused with 429`);
    ok(row.afterLimit !== 429, `${row.route}: the right passphrase is never locked out by the counter (answered ${row.afterLimit})`);
    ok(row.otherClient !== 429, `${row.route}: another client is not locked out (${row.otherClient})`);
  }
}

/* ---------- 3. a paid download survives its own counter ---------- */
{
  const flaky = memoryKV();
  const realPut = flaky.put.bind(flaky);
  flaky.put = async (key, value, options) => {
    if (String(key).startsWith('stats:')) throw new Error('KV write refused (regression)');
    return realPut(key, value, options);
  };
  const {server, base} = await listen({ORDERS: flaky, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
  const upload = await fetch(`${base}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: Buffer.from('PK-regression-bytes')});
  eq(upload.status, 200, 'the product file is uploaded');
  const created = await call(base, 'POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل', phone: '01000000010'}}});
  const order = await created.json();
  const confirmed = await call(base, 'POST', '/api/admin/confirm', {body: {reference: order.reference}, headers: {'x-seller-passphrase': PASS}});
  const confirmation = await confirmed.json();
  const link = new URL(confirmation.download.link);
  const download = await fetch(`${base}${link.pathname}${link.search}`);
  eq(download.status, 200, 'the buyer still gets a 200 when the counter cannot be written');
  const bytes = Buffer.from(await download.arrayBuffer());
  eq(bytes.toString(), 'PK-regression-bytes', 'and the bytes are exactly the file he paid for');
  ok(download.headers.get('content-disposition')?.includes('package.zip'), 'with the file name still attached');
  ok(download.headers.get('x-content-type-options') === 'nosniff', 'and the security headers on the stream itself');
  eq([...flaky.store.keys()].filter((key) => key.startsWith('stats:')).length, 0, 'no counter was written, so nothing was silently half-counted');
  server.close();

  // the same route on a healthy store still counts, so the guard did not turn the counter off
  const healthy = memoryKV();
  const second = await listen({ORDERS: healthy, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
  await fetch(`${second.base}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: Buffer.from('PK-healthy')});
  const order2 = await (await call(second.base, 'POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل', phone: '01000000011'}}})).json();
  const confirmation2 = await (await call(second.base, 'POST', '/api/admin/confirm', {body: {reference: order2.reference}, headers: {'x-seller-passphrase': PASS}})).json();
  const link2 = new URL(confirmation2.download.link);
  await fetch(`${second.base}${link2.pathname}${link2.search}`);
  eq(healthy.store.get('stats:restock-desk'), '1', 'a healthy store counts the download once');
  second.server.close();
}

console.log(`PASS ${checks} security regression checks: headers on all ${ROUTES.length} API route pairs, a 429 on all ${ADMIN.length} admin route pairs after ten guesses, and a paid download that survives a refused counter while a healthy one still counts`);
