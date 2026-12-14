// A probe, not a pass/fail suite. It measures three things the owner asked about
// and prints what it found, so a gap is visible instead of assumed:
//   1. security headers on every /api/* route,
//   2. rate limiting on every admin route,
//   3. what a buyer gets when the download counter cannot be written.
// It never changes product code and always exits 0.
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

const PASS = 'probe-pass';
const SECRET = 'probe-secret';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The same table qa/commerce-dev-server.mjs mounts.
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
const HEADERS = ['x-content-type-options', 'referrer-policy', 'x-frame-options', 'content-security-policy', 'cache-control'];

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

/* ---------- 1. headers on every route ---------- */
const {server, base} = await listen({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
const headerRows = [];
for (const [method, path] of ROUTES) {
  const response = await call(base, method, path, {body: method === 'GET' || method === 'DELETE' ? undefined : {}, headers: {'x-seller-passphrase': PASS}});
  const present = HEADERS.filter((name) => response.headers.get(name));
  headerRows.push({route: `${method} ${path}`, status: response.status, present});
}
console.log('== 1. security headers per /api route ==');
for (const row of headerRows) console.log(`   ${String(row.status).padEnd(4)} ${row.route.padEnd(34)} ${row.present.length ? row.present.join(', ') : 'NONE of ' + HEADERS.join('/')}`);
const withNoSniff = headerRows.filter((r) => r.present.includes('x-content-type-options')).length;
const withReferrer = headerRows.filter((r) => r.present.includes('referrer-policy')).length;
const withFrame = headerRows.filter((r) => r.present.includes('x-frame-options')).length;
const withCsp = headerRows.filter((r) => r.present.includes('content-security-policy')).length;
const withNoStore = headerRows.filter((r) => (r.present.includes('cache-control') && true)).length;
console.log(`   ROUTES=${ROUTES.length} nosniff=${withNoSniff} referrer-policy=${withReferrer} x-frame-options=${withFrame} csp=${withCsp} cache-control=${withNoStore}`);

/* ---------- 2. rate limiting on admin routes ---------- */
console.log('== 2. rate limiting on admin routes (12 unauthenticated requests each) ==');
const rateRows = [];
for (const [method, path] of ADMIN) {
  // a fresh store per route, so one route's counter cannot answer for another
  const fresh = await listen({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
  const codes = [];
  for (let i = 0; i < 12; i += 1) {
    codes.push((await call(fresh.base, method, path, {body: method === 'GET' || method === 'DELETE' ? undefined : {}, headers: {'cf-connecting-ip': '10.5.5.5'}})).status);
  }
  fresh.server.close();
  const unique = [...new Set(codes)].sort();
  rateRows.push({route: `${method} ${path}`, unique, throttled: unique.includes(429)});
  console.log(`   ${`${method} ${path}`.padEnd(30)} codes=${unique.join(',')} 429=${unique.includes(429)}`);
}
// the same probe on the three auth routes that are meant to throttle
const authThrottle = [];
for (const [path, body] of [['/api/auth/login', {email: 'probe@example.com', password: 'wrongpass1'}], ['/api/auth/register', {email: 'probe2@example.com', password: 'ProbePass123'}], ['/api/auth/reset-request', {email: 'probe@example.com'}]]) {
  const codes = [];
  for (let i = 0; i < 12; i += 1) codes.push((await call(base, 'POST', path, {body})).status);
  const unique = [...new Set(codes)].sort();
  authThrottle.push({path, unique});
  console.log(`   ${path.padEnd(28)} codes=${unique.join(',')} 429=${unique.includes(429)}`);
}
console.log(`   ADMIN_ROUTE_PAIRS=${ADMIN.length} throttled=${rateRows.filter((r) => r.throttled).length} auth_routes_throttled=${authThrottle.filter((r) => r.unique.includes(429)).length}/3`);

/* ---------- 3. what a buyer gets when the counter write fails ---------- */
console.log('== 3. download when the counter write throws ==');
const flaky = memoryKV();
const realPut = flaky.put.bind(flaky);
flaky.put = async (key, value, options) => {
  if (String(key).startsWith('stats:')) throw new Error('KV write refused (probe)');
  return realPut(key, value, options);
};
const {server: brokenServer, base: brokenBase} = await listen({ORDERS: flaky, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
const upload = await fetch(`${brokenBase}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: Buffer.from('PK-probe-bytes')});
console.log(`   upload=${upload.status} ${(await upload.text()).slice(0, 80)}`);
const created = await call(brokenBase, 'POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل', phone: '01000000009'}}});
const createdBody = await created.json();
const confirmed = await call(brokenBase, 'POST', '/api/admin/confirm', {body: {reference: createdBody.reference}, headers: {'x-seller-passphrase': PASS}});
const confirmedBody = await confirmed.json();
const link = String(confirmedBody.download?.url || confirmedBody.download?.link || '');
console.log(`   confirm keys=${Object.keys(confirmedBody).join(',')} download=${JSON.stringify(confirmedBody.download).slice(0, 120)}`);
const download = link ? await call(brokenBase, 'GET', new URL(link).pathname + new URL(link).search) : {status: 'no-link', text: async () => ''};
const downloadBody = await download.text();
console.log(`   order=${created.status} confirm=${confirmed.status} download=${download.status} bytes=${downloadBody.length} body=${downloadBody.slice(0, 90).replaceAll('\n', ' ')}`);
console.log(`   stat keys written=${[...flaky.store.keys()].filter((k) => k.startsWith('stats:')).length}`);

server.close();
brokenServer.close();
await sleep(50);
console.log('PROBE done — this prints the measured state, it asserts nothing');
