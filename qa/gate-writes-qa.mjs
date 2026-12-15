// What a day of guessing costs the store in KV writes, and that the door reopens.
//
// Every failed admin attempt used to write two keys. Sixty attempts to reach the lock,
// ninety-six lock windows a day: 11,520 writes worst case against a free allowance of
// 1,000. Worse, the account-wide counter could never reach sixty — the per-client block
// throttled a guesser to ten tries per quarter hour, so the fifteen-minute window reset
// before the total climbed, and the growing lock never fired. Measured: 950 writes a
// day, a steady drip.
//
// The gate now keeps one record in one key, writes at most once per failed attempt,
// writes nothing while a block stands, and lengthens the block each time it is
// re-earned. This suite holds all of that:
//
//   - a correct passphrase opens the door and writes nothing
//   - ten wrong guesses from one client close that client, at one write per guess
//   - attempts behind a closed door write nothing
//   - a second client is not punished for the first one's guesses
//   - the account-wide lock closes at sixty, and costs sixty writes
//   - a hundred attempts after the lock write nothing at all
//   - the door reopens when the block expires, with no manual reset
//   - the next lock is longer than the first (15 min, then 30)
//   - a simulated day of continuous guessing stays far under the allowance
//
// The clock here is a fake: time is advanced by the test, not waited out. The write
// counts are exact for the code path, and they are a simulation of a day, not a
// reading from a production deployment. A real day's number needs a real host.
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
const gateStore = (label) => {
  const store = memoryKV();
  const writes = [];
  const realPut = store.put.bind(store);
  store.put = async (key, value, options) => { if (String(key).startsWith('rladm')) writes.push({at: clock, key}); return realPut(key, value, options); };
  store.writes = writes;
  return store;
};

/* ---------- one client, then another ---------- */
{
  const store = gateStore('client');
  const {server, base} = await listen({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'gate-writes'});
  const attempt = (passphrase, ip = '198.51.100.1') => fetch(`${base}/api/admin/summary`, {headers: {'x-seller-passphrase': passphrase, 'cf-connecting-ip': ip}});

  eq((await attempt(PASS)).status, 200, 'the right passphrase opens the panel');
  eq(store.writes.length, 0, 'and writes nothing at all');

  const wrong = [];
  for (let i = 0; i < 10; i += 1) wrong.push((await attempt('wrong')).status);
  eq(wrong.filter((code) => code === 401).length, 10, 'ten wrong guesses are answered as wrong guesses');
  eq(store.writes.length, 10, `ten wrong guesses cost ten writes, one each (${store.writes.length})`);
  eq((await attempt('wrong')).status, 429, 'the eleventh from that client meets a closed door');
  eq(store.writes.length, 10, 'and a blocked attempt writes nothing');

  eq((await attempt('wrong', '198.51.100.2')).status, 401, 'a second client is not punished for the first one');
  const afterSecond = store.writes.length;
  eq(afterSecond, 11, 'that client costs one write of its own');

  // the account-wide lock: sixty wrong guesses, counted across clients
  let clientIndex = 3;
  while (store.writes.length < 60) {
    const ip = `198.51.100.${clientIndex}`;
    for (let i = 0; i < 10 && store.writes.length < 60; i += 1) await attempt('wrong', ip);
    clientIndex += 1;
  }
  const writesAtLock = store.writes.length;
  eq(writesAtLock, 60, `the account-wide lock closes at sixty wrong guesses, for sixty writes (${writesAtLock})`);
  eq((await attempt(PASS, '192.0.2.10')).status, 200, 'and the right passphrase still opens the door, from any address');

  const writesBeforeQuiet = store.writes.length;
  for (let i = 0; i < 100; i += 1) await attempt('wrong', `203.0.113.${i % 200}`);
  eq(store.writes.length, writesBeforeQuiet, 'a hundred attempts behind the closed door write nothing at all');

  // the block expires and the seller walks back in
  clock += 16 * 60 * 1000;
  eq((await attempt(PASS, '192.0.2.11')).status, 200, 'when the block expires the seller is back in with his passphrase, no reset');

  // the second lock is longer than the first — and it still only closes the door on guesses
  for (let i = 0; i < 60; i += 1) await attempt('wrong', `203.0.114.${i}`);
  const secondLock = await attempt('wrong', '192.0.2.12');
  eq(secondLock.status, 429, 'a second round of guessing closes the door on guesses again');
  eq((await attempt(PASS, '192.0.2.15')).status, 200, 'and the passphrase still opens it while guesses wait outside');
  clock += 16 * 60 * 1000;
  eq((await attempt('wrong', '192.0.2.13')).status, 429, 'sixteen minutes later a guess is still shut: the second block is thirty minutes');
  clock += 15 * 60 * 1000;
  eq((await attempt('wrong', '192.0.2.14')).status, 401, 'and thirty-one minutes later a guess is answered again');

  const record = JSON.parse(store.store.get('rladm'));
  ok(record.strikes >= 2, `the record remembers how many times the door was shut (${record.strikes} strikes)`);
  eq(new Set(store.writes.map((write) => write.key)).size, 1, 'and every write in the whole run touched one gate key');
  server.close();
}

/* ---------- a day of continuous guessing ---------- */
{
  clock = realNow();
  const store = gateStore('day');
  const {server, base} = await listen({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'gate-writes'});
  const DAY = 24 * 60 * 60 * 1000;
  const startedAt = clock;
  let attempts = 0;
  let refused = 0;
  while (clock - startedAt < DAY) {
    const response = await fetch(`${base}/api/admin/summary`, {headers: {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': '203.0.113.9'}});
    attempts += 1;
    if (response.status === 429) refused += 1;
    clock += 2000;
  }
  const perDay = store.writes.length;
  console.log(`   simulated day of guessing: ${attempts} attempts, ${refused} refused behind a closed door, ${perDay} KV writes`);

  ok(perDay < 1000, `a simulated day of guessing stays under the free allowance of 1,000 writes (${perDay})`);
  ok(perDay < 500, `and under half of it, leaving room for real traffic (${perDay})`);
  eq(refused > attempts / 2, true, `most of the day is spent behind a closed door (${refused} of ${attempts} attempts)`);
  eq(new Set(store.writes.map((write) => write.key)).size, 1, 'the day touches one key');
  const record = JSON.parse(store.store.get('rladm'));
  ok(record.blockedUntil > clock - 1000, 'and the day ends with a block that still stands, carried by the last write');
  ok(record.strikes >= 2, `the blocks grew as they were re-earned (${record.strikes} strikes)`);
  server.close();
}

Date.now = realNow;
console.log(`PASS ${checks} gate-write checks: one KV write per failed guess and none for a correct one, none while the door is shut, the client lock at ten and the account lock at sixty, a longer block each time it is re-earned, the seller back in when it expires, and a simulated day of guessing under 500 writes against an allowance of 1,000 (simulated with a fake clock, not read from a deployment)`);
