// What each endpoint actually costs, measured rather than guessed.
//
// Every commerce and admin route is called 100 times against the dev server, with
// the same handler files a deploy runs. For each route it prints:
//   p50 / p95 wall time, mean CPU time for the request, and the KV operations the
//   route spent (a read or a write is billed and limited separately from CPU).
//
// The CPU number is this process's CPU time across the request, so it includes the
// handler and the local server. It is a ranking and a warning line, not a Worker
// CPU measurement: a real Cloudflare run is still the only way to read that meter.
// The flag column uses the free plan's 10 ms CPU limit per request as the line.
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

const PASS = 'bench-pass';
const SECRET = 'bench-secret';
const ITERATIONS = Number(process.env.BENCH_ITERATIONS || 100);
const WARMUP = 5;
const SEED_ORDERS = Number(process.env.BENCH_SEED || 50);
// Cloudflare allows 1,000 KV operations in one Worker invocation, on both plans.
// The routes that read every order cost about one operation per order, so a store
// of roughly a thousand orders would break the panel and sign-in outright. 500 is
// the point where this bench stops being a benchmark and becomes a warning: past
// it, the per-order scan has to be replaced by an index before it is measured
// again. See PERFORMANCE.md.
const ORDER_CEILING_WARNING = 500;
const KV_OPERATIONS_PER_INVOCATION = 1000;

const kv = memoryKV();
const counters = {get: 0, put: 0, list: 0, delete: 0};
for (const name of Object.keys(counters)) {
  const original = kv[name].bind(kv);
  kv[name] = async (...args) => { counters[name] += 1; return original(...args); };
}
const {server} = createServer({ORDERS: kv, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: SECRET});
const port = 7300 + Math.floor(Math.random() * 200);
await new Promise((r) => server.listen(port, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${port}`;
const json = {'content-type': 'application/json'};

// Every seed and prepare call drains its body. A response nobody reads leaves the
// socket busy, and the server work for it then lands inside the next measurement.
const api = async (method, path, {body, headers = {}} = {}) => {
  const response = await fetch(`${BASE}${path}`, {
    method, headers: {...json, ...headers}, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return {status: response.status, headers: response.headers, text, json: () => JSON.parse(text)};
};

/* ---------- seed a store the size of a working one ---------- */
await fetch(`${BASE}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: Buffer.from('PK-bench')});
// Three published products: a paused one refuses the order, and a seed that
// silently fails would bench an empty store.
const slugs = ['restock-desk', 'freelancer-business-os', 'social-seller-ecommerce-os'];
for (let i = 0; i < SEED_ORDERS; i += 1) {
  await api('POST', '/api/orders', {body: {items: [{slug: slugs[i % slugs.length], qty: 1}], customer: {name: `عميل ${i}`, phone: `0100000${String(i).padStart(4, '0')}`, email: `buyer${i}@example.com`}}});
}
const seededOrders = [...kv.store.keys()].filter((key) => key.startsWith('order:'));
for (let i = 0; i < 25; i += 1) {
  const reference = seededOrders[i].replace('order:', '');
  await api('POST', '/api/admin/confirm', {body: {reference}, headers: {'x-seller-passphrase': PASS}});
}
await api('POST', '/api/auth/register', {body: {email: 'bench-account@example.com', password: 'BenchPass123', name: 'حساب'}});
const sessionCookie = (await api('POST', '/api/auth/login', {body: {email: 'bench-account@example.com', password: 'BenchPass123'}})).headers.get('set-cookie').split(';')[0];

const firstPending = async () => {
  for (const key of [...kv.store.keys()].filter((name) => name.startsWith('order:'))) {
    const order = JSON.parse(kv.store.get(key));
    if (order.state === 'awaiting_payment') return order.reference;
  }
  const created = (await api('POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'طازج', phone: '01099990000'}}})).json();
  return created.reference;
};
const freshOrder = async () => (await api('POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'طازج', phone: '01099990001'}}})).json().reference;
const deliveryToken = await (async () => {
  const reference = seededOrders[0].replace('order:', '');
  const view = JSON.parse(kv.store.get(`order:${reference}`));
  return view;
})();

let unique = 0;
const ROUTES = [
  {name: 'GET /api/stats', path: () => '/api/stats?slug=restock-desk', method: 'GET', path: () => '/api/stats?slug=restock-desk'},
  {name: 'POST /api/orders', path: () => '/api/orders', method: 'POST', prepare: () => ({body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '01011112222'}}})},
  {name: 'GET /api/orders (buyer)', method: 'GET', prepare: async () => {
    const created = (await api('POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '01011113333'}}})).json();
    return {path: `/api/orders?ref=${created.reference}&t=${created.token}`, headers: {}};
  }},
  {name: 'GET /api/auth/me', method: 'GET', path: () => '/api/auth/me', headers: {cookie: sessionCookie}},
  {name: 'POST /api/auth/login', path: () => '/api/auth/login', method: 'POST', prepare: () => ({body: {email: 'bench-account@example.com', password: 'BenchPass123'}})},
  {name: 'POST /api/auth/register', path: () => '/api/auth/register', method: 'POST', prepare: () => ({body: {email: `bench-${unique += 1}@example.com`, password: 'BenchPass123', name: 'حساب'}})},
  {name: 'POST /api/auth/reset-request', path: () => '/api/auth/reset-request', method: 'POST', prepare: () => ({body: {email: `nobody-${unique += 1}@example.com`}})},
  {name: 'POST /api/auth/reset-complete', path: () => '/api/auth/reset-complete', method: 'POST', prepare: () => ({body: {token: 'not-a-real-token', password: 'AnotherPass123'}})},
  {name: 'POST /api/auth/logout', path: () => '/api/auth/logout', method: 'POST', prepare: () => ({headers: {cookie: sessionCookie}})},
  {name: 'GET /api/admin/orders', method: 'GET', path: () => '/api/admin/orders', headers: {'x-seller-passphrase': PASS}},
  {name: 'GET /api/admin/summary', method: 'GET', path: () => '/api/admin/summary', headers: {'x-seller-passphrase': PASS}},
  {name: 'GET /api/admin/customers', method: 'GET', path: () => '/api/admin/customers?q=buyer', headers: {'x-seller-passphrase': PASS}},
  {name: 'GET /api/admin/products', method: 'GET', path: () => '/api/admin/products', headers: {'x-seller-passphrase': PASS}},
  {name: 'PUT /api/admin/products', path: () => '/api/admin/products', method: 'PUT', prepare: () => ({body: {slug: 'restock-desk', available: true}, headers: {'x-seller-passphrase': PASS}})},
  {name: 'GET /api/admin/export', method: 'GET', path: () => '/api/admin/export', headers: {'x-seller-passphrase': PASS}},
  {name: 'GET /api/admin/library', method: 'GET', path: () => '/api/admin/library', headers: {'x-seller-passphrase': PASS}},
  {name: 'GET /api/admin/resets', method: 'GET', path: () => '/api/admin/resets', headers: {'x-seller-passphrase': PASS}},
  {name: 'GET /api/admin/upload (state)', method: 'GET', path: () => '/api/admin/upload?slug=restock-desk', headers: {'x-seller-passphrase': PASS}},
  {name: 'PUT /api/admin/upload', path: () => '/api/admin/upload?slug=restock-desk', method: 'PUT', prepare: () => ({raw: Buffer.from('PK-bench-bytes'), headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, path: '/api/admin/upload?slug=restock-desk'})},
  {name: 'POST /api/admin/confirm', path: () => '/api/admin/confirm', method: 'POST', prepare: async () => ({body: {reference: await freshOrder()}, headers: {'x-seller-passphrase': PASS}})},
  {name: 'POST /api/admin/delivery', path: () => '/api/admin/delivery', method: 'POST', prepare: async () => ({body: {reference: await freshOrder()}, headers: {'x-seller-passphrase': PASS}})},
  {name: 'POST /api/admin/resets', path: () => '/api/admin/resets', method: 'POST', prepare: () => ({body: {email: 'bench-account@example.com'}, headers: {'x-seller-passphrase': PASS}})},
];

const time = async (method, path, {body, raw, headers = {}}) => {
  const started = process.cpuUsage();
  const before = {...counters};
  const response = await fetch(`${BASE}${path}`, {method, headers: {...json, ...headers}, body: raw ?? (body === undefined ? undefined : JSON.stringify(body))});
  await response.arrayBuffer();
  const cpu = process.cpuUsage(started);
  return {
    status: response.status,
    cpuMs: (cpu.user + cpu.system) / 1000,
    kvOps: counters.get - before.get + counters.put - before.put + counters.list - before.list + counters.delete - before.delete,
  };
};

// Every route is measured against the same store. Without this, the routes whose
// prepare creates an order (confirm, delivery, orders) would grow the store as the
// bench runs, and the list endpoints would look slower only because they ran later.
const snapshot = new Map(kv.store);
const restore = () => {
  kv.store.clear();
  for (const [key, value] of snapshot) kv.store.set(key, value);
};

const rows = [];
for (const route of ROUTES) {
  restore();
  for (let i = 0; i < WARMUP; i += 1) {
    const prepared = {...(route.prepare ? await route.prepare() : {})};
    prepared.headers = {...(route.headers || {}), ...(prepared.headers || {})};
    await time(route.method, prepared.path || (route.path ? route.path() : ''), prepared);
  }
  const walls = [];
  const cpus = [];
  const ops = [];
  const statuses = new Set();
  for (let i = 0; i < ITERATIONS; i += 1) {
    const prepared = {...(route.prepare ? await route.prepare() : {})};
    prepared.headers = {...(route.headers || {}), ...(prepared.headers || {})};
    const started = process.hrtime.bigint();
    const result = await time(route.method, prepared.path || (route.path ? route.path() : ''), prepared);
    walls.push(Number(process.hrtime.bigint() - started) / 1e6);
    cpus.push(result.cpuMs);
    ops.push(result.kvOps);
    statuses.add(result.status);
  }
  walls.sort((a, b) => a - b);
  const pick = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  rows.push({
    route: route.name,
    status: [...statuses].join('/'),
    p50: pick(walls, 0.5),
    p95: pick(walls, 0.95),
    cpu: mean(cpus),
    kv: mean(ops),
  });
}

rows.sort((a, b) => b.cpu - a.cpu);
const flag = (cpu) => (cpu >= 10 ? 'OVER 10ms' : cpu >= 5 ? 'near' : '');
console.log(`route                          status   p50ms  p95ms  cpuMs  kvOps  flag`);
for (const row of rows) {
  console.log(`${row.route.padEnd(30)} ${String(row.status).padEnd(8)} ${row.p50.toFixed(2).padStart(6)} ${row.p95.toFixed(2).padStart(6)} ${row.cpu.toFixed(2).padStart(6)} ${row.kv.toFixed(1).padStart(6)}  ${flag(row.cpu)}`);
}
const over = rows.filter((row) => row.cpu >= 10);
const near = rows.filter((row) => row.cpu >= 5 && row.cpu < 10);
console.log(`BENCH ${rows.length} routes x ${ITERATIONS} requests on a store with ${SEED_ORDERS} orders: over10ms=${over.length} near10ms=${near.length}`);
if (over.length) console.log(`over: ${over.map((row) => `${row.route} ${row.cpu.toFixed(1)}ms`).join(' | ')}`);
if (near.length) console.log(`near: ${near.map((row) => `${row.route} ${row.cpu.toFixed(1)}ms`).join(' | ')}`);
const worstKv = [...rows].sort((a, b) => b.kv - a.kv).slice(0, 5);
console.log(`most KV operations per request: ${worstKv.map((row) => `${row.route} ${row.kv.toFixed(1)}`).join(' | ')}`);
const worst = worstKv[0];
console.log(`headroom: ${worst.route} used ${worst.kv.toFixed(0)} of ${KV_OPERATIONS_PER_INVOCATION} KV operations at ${SEED_ORDERS} orders (${(KV_OPERATIONS_PER_INVOCATION - worst.kv).toFixed(0)} left)`);
server.close();
if (SEED_ORDERS > ORDER_CEILING_WARNING) {
  console.error(`FAIL the test store holds ${SEED_ORDERS} orders, past the ${ORDER_CEILING_WARNING}-order warning line: the per-order scan is getting close to the 1,000-operation ceiling, which is the point to build the order index (see PERFORMANCE.md).`);
  process.exitCode = 1;
}
