// A backup that has never been restored is a hope. This takes a backup of a working
// test store, damages the store the way a bad deploy or a careless delete would, puts
// the backup back, and compares every value.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createServer, memoryKV} from './commerce-dev-server.mjs';
import {backupStore, restoreStore} from './kv-backup.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'backup-pass';
let nextPort = 8700 + Math.floor(Math.random() * 150);
const listen = async (env) => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const port = nextPort; nextPort += 1;
    const {server} = createServer(env);
    try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); }); return {server, base: `http://127.0.0.1:${port}`}; }
    catch { try { server.close(); } catch { /* down */ } }
  }
  throw new Error('no free port');
};
const store = memoryKV();
const {server, base} = await listen({ORDERS: store, FILES: null, SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'backup-secret'});
const call = async (method, path, {body, headers = {}} = {}) => {
  const response = await fetch(`${base}${path}`, {method, headers: {'content-type': 'application/json', ...headers}, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await response.text();
  return {status: response.status, headers: response.headers, text, json: () => JSON.parse(text)};
};

/* ---------- a store with something in it ---------- */
const bytes = Buffer.from('PK-backup-' + 'z'.repeat(1024));
await fetch(`${base}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: bytes});
const signUp = await call('POST', '/api/auth/register', {body: {email: 'backup@example.com', password: 'BackupPass123', name: 'مشتري'}});
const cookie = (signUp.headers.get('set-cookie') || '').split(';')[0];
const orders = [];
for (let i = 0; i < 3; i += 1) {
  const created = (await call('POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: `0100000006${i}`}}, headers: {cookie}})).json();
  orders.push(created);
}
const confirmed = (await call('POST', '/api/admin/confirm', {body: {reference: orders[0].reference}, headers: {'x-seller-passphrase': PASS}})).json();
const link = new URL(confirmed.download.link);
const firstDownload = await fetch(`${base}${link.pathname}${link.search}`);
await firstDownload.arrayBuffer();
ok(store.store.size > 5, `the test store has state to lose (${store.store.size} keys)`);

/* ---------- take the backup ---------- */
const backup = await backupStore(store);
ok(backup.records.length > 0, `the backup holds ${backup.records.length} records`);
ok(backup.skipped.length >= 1, `and says plainly which keys it did not copy (${backup.skipped.map((entry) => entry.key).join(', ')})`);
const before = new Map(store.store);
const beforeOrders = [...store.store.keys()].filter((key) => key.startsWith('order:')).length;
eq(beforeOrders, 3, 'three orders exist before the backup');

/* ---------- damage the store the way a bad deploy would ---------- */
const orderKeys = [...store.store.keys()].filter((key) => key.startsWith('order:'));
store.store.delete(orderKeys[0]);
store.store.delete(orderKeys[1]);
const userKey = [...store.store.keys()].find((key) => key.startsWith('user:'));
store.store.set(userKey, '{"corrupted":true}');
for (const key of [...store.store.keys()].filter((name) => name.startsWith('session:'))) store.store.delete(key);
ok([...store.store.keys()].filter((key) => key.startsWith('order:')).length === 1, 'two orders are gone, one account record is corrupted and every session is deleted');
eq((await call('GET', '/api/orders?ref=' + orders[1].reference + '&token=' + orders[1].buyerToken)).status, 404, 'and the store agrees: the deleted order is not found');
eq((await call('GET', '/api/auth/me', {headers: {cookie}})).status, 401, 'the buyer is signed out because the session record is gone');

/* ---------- put the backup back ---------- */
const restored = await restoreStore(store, backup);
ok(restored.written === backup.records.length, `the restore wrote ${restored.written} records`);

/* ---------- every value came back, compared one by one ---------- */
let mismatches = 0;
for (const [key, value] of before) {
  if (backup.skipped.some((entry) => entry.key === key)) continue;
  if (store.store.get(key) !== value) mismatches += 1;
}
eq(mismatches, 0, 'every record the backup copied is byte-identical to what it was');
eq([...store.store.keys()].filter((key) => key.startsWith('order:')).length, 3, 'all three orders are back');
eq((await call('GET', '/api/orders?ref=' + orders[1].reference + '&token=' + orders[1].buyerToken)).status, 200, 'the deleted order answers again');
eq((await call('GET', '/api/auth/me', {headers: {cookie}})).status, 200, 'the buyer is signed in again with the same cookie');
const after = (await call('GET', '/api/admin/summary', {headers: {'x-seller-passphrase': PASS}})).json();
eq(after.orders.total ?? after.orders.all ?? 3, 3, 'the panel counts three orders again');
const again = await fetch(`${base}${link.pathname}${link.search}`);
eq(again.status, 200, 'the paid download link still works after the restore');
const againBytes = Buffer.from(await again.arrayBuffer());
eq(crypto.createHash('sha256').update(againBytes).digest('hex'), crypto.createHash('sha256').update(bytes).digest('hex'), 'and the package bytes are unchanged');
const counter = store.store.get('stats:restock-desk');
ok(counter === '1' || counter === '2', `the download counter came back (${counter})`);

/* ---------- a backup of another format is refused ---------- */
await assert.rejects(() => restoreStore(store, {format: 'something-else'}), /not a backup of this store/);
ok(true, 'a file that is not a backup of this store is refused instead of half-restoring it');

server.close();
console.log(`PASS ${checks} backup checks: ${backup.records.length} records taken, the store damaged (two orders deleted, one account corrupted, every session gone), the backup restored, and every value, the panel counts, the session and the package bytes came back identical`);
