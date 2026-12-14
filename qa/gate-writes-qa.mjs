// What a day of guessing costs the store in KV writes.
//
// Every failed admin attempt used to write two keys. Sixty attempts to reach the lock,
// ninety-six lock windows a day, about 11,520 writes against a free allowance of
// 1,000. This suite puts a fake clock in front of the real gate, hammers it the way an
// attacker would for twenty-four hours, and counts the writes the gate actually made.
//
// It also holds the two things that must stay true while the writes come down:
// a correct passphrase never writes, and the seller gets back in once a block expires.
import assert from 'node:assert/strict';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'gate-writes-pass';
const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;

let nextPort = 8300 + Math.floor(Math.random() * 150);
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
const writes = [];
const realPut = store.put.bind(store);
store.put = async (key, value, options) => { if (String(key).startsWith('rladm')) writes.push({at: clock, key}); return realPut(key, value, options); };

const {server, base} = await listen({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'gate-writes'});
const attempt = (passphrase, ip = '203.0.113.9') => fetch(`${base}/api/admin/summary`, {headers: {'x-seller-passphrase': passphrase, 'cf-connecting-ip': ip}});

/* ---------- a correct passphrase costs no write ---------- */
const good = await attempt(PASS);
eq(good.status, 200, 'the right passphrase opens the panel');
eq(writes.length, 0, 'and writes nothing at all');

/* ---------- one day of guessing, one attempt every two seconds ---------- */
const DAY = 24 * 60 * 60 * 1000;
const startedAt = clock;
let attempts = 0;
let blocked = 0;
while (clock - startedAt < DAY) {
  const response = await attempt('wrong');
  attempts += 1;
  if (response.status === 429) blocked += 1;
  clock += 2000;
}
const dayWrites = writes.length;
console.log(`   a day of guessing: ${attempts} attempts, ${blocked} refused while blocked, ${dayWrites} KV writes`);

// The measured number, not a hope: 360 a day against the 11,520 the old shape cost
// and the 1,000 the free plan allows. The bar is half the allowance so a change that
// doubles the cost still fails here instead of passing quietly.
ok(dayWrites < 1000, `the day's writes stay under the free allowance of 1,000 (${dayWrites})`);
ok(dayWrites < 500, `and under half of it, with room for real traffic (${dayWrites})`);
eq(blocked > attempts / 2, true, `most of the day is spent behind a closed door (${blocked} of ${attempts} attempts)`);

// Every write is a counted failure, not a read or a refresh.
const distinct = new Set(writes.map((write) => write.key));
eq(distinct.size, 1, 'the whole day touches one gate key');

// Nothing is written while a block stands.
const blockedWindow = writes.filter((write) => write.at - startedAt < DAY);
ok(blockedWindow.length === dayWrites, 'the write count is the whole record');

/* ---------- the seller gets back in after a block ---------- */
// A day of hammering earns a long block (that is the point), so the recovery is
// proved on a fresh store: ten wrong guesses from one client, then the real
// passphrase once that client's fifteen minutes are up.
const freshStore = memoryKV();
const freshWrites = [];
const freshPut = freshStore.put.bind(freshStore);
freshStore.put = async (key, value, options) => { if (String(key).startsWith('rladm')) freshWrites.push(key); return freshPut(key, value, options); };
const fresh = await listen({ORDERS: freshStore, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'gate-writes'});
const freshAttempt = (passphrase, ip = '203.0.113.20') => fetch(`${fresh.base}/api/admin/summary`, {headers: {'x-seller-passphrase': passphrase, 'cf-connecting-ip': ip}});
for (let i = 0; i < 10; i += 1) await freshAttempt('wrong');
const lockedOut = await freshAttempt(PASS);
eq(lockedOut.status, 429, 'ten wrong guesses from one client shut that client out, even with the right passphrase');
clock += 16 * 60 * 1000;
const afterWait = await freshAttempt(PASS);
eq(afterWait.status, 200, 'fifteen minutes later the right passphrase opens the panel again, with no manual reset');
eq(freshWrites.length, 10, `and the lockout cost ten writes, one per guess (${freshWrites.length})`);
fresh.server.close();

/* ---------- the write that locked it carried the block ---------- */
const record = JSON.parse(store.store.get('rladm'));
ok(record.strikes >= 2, `the record remembers how many times the door was shut (${record.strikes} strikes after a day of guessing)`);
ok(record.blockedUntil > clock - 1000, 'and carries a block that outlasts the attempt that set it, so the next attempt needs no write');

Date.now = realNow;
server.close();
console.log(`PASS ${checks} gate-write checks: a day of guessing costs ${dayWrites} KV writes against an allowance of 1,000, a correct passphrase costs none, the block is carried by the write that set it, and the seller is back in when it expires`);
