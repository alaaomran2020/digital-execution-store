// The measurement endpoint must never be able to stop the shop.
//
// /api/track writes into the same KV namespace the orders live in, against the
// same daily write quota (1,000 on the Free plan). Before this suite existed the
// endpoint had no limit and wrote one key per event, so about fifty POSTs of
// twenty events were enough to exhaust the day and make every order fail.
//
// What this checks, against the real handlers on the local server:
//   1. a burst of 200 rapid requests (1,000 events) is answered 204 and writes at
//      most the collector's own daily ceiling;
//   2. the burst leaves no per-event keys behind (the record is one key per day);
//   3. the per-address and per-session limits hold, so the events actually
//      recorded stay far below what was sent;
//   4. after the burst, creating an order still succeeds and confirming it still
//      returns the buyer's link;
//   5. confirming the same order twice returns the same successful answer instead
//      of 409 cannot-pay-from-paid.
import assert from 'node:assert/strict';
import {createServer, memoryKV} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok ${String(checks).padStart(3)} ${message}`); };

const PASS = 'track-pass';
const PORT = 7600 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;

/* A KV that counts writes, so the suite can hold the collector to its ceiling
   instead of trusting the comment above it. */
const kv = memoryKV();
let writes = 0;
const counted = {
  get: (key, options) => kv.get(key, options),
  delete: (key) => kv.delete(key),
  list: (options) => kv.list(options),
  put: async (key, value, options) => { writes += 1; return kv.put(key, value, options); },
};

const {server} = createServer({ORDERS: counted, SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'track-secret'});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const post = (path, body, headers = {}) => fetch(`${BASE}${path}`, {
  method: 'POST',
  headers: {'content-type': 'application/json', ...headers},
  body: JSON.stringify(body),
});

/* ---------- 1. the burst ---------- */
const SESSION = 'burst-session-1';
const before = writes;
let answered = 0;
let refused = 0;
for (let i = 0; i < 200; i += 1) {
  const events = Array.from({length: 5}, (_, n) => ({
    event: n % 2 ? 'product_view' : 'store_view',
    product_slug: 'restock-desk',
    session_id: SESSION,
    path: '/products/',
  }));
  const response = await post('/api/track', {events});
  if (response.status === 204) answered += 1; else refused += 1;
}
const trackWrites = writes - before;
eq(answered, 200, 'all 200 rapid requests are answered 204 (measurement never errors at the client)');
eq(refused, 0, 'no request in the burst is refused with an error status');
ok(trackWrites <= 150, `the burst cost ${trackWrites} KV writes, inside the collector's 150-a-day ceiling`);
ok(trackWrites < 200, `the burst did not cost one write per request (${trackWrites} writes for 200 requests)`);

/* ---------- 2. one aggregated record, no per-event keys ---------- */
const keys = [...kv.store.keys()];
eq(keys.filter((key) => key.startsWith('evt:')), [], 'no per-event key was written');
ok(keys.some((key) => key.startsWith('trk:')), 'the daily aggregate record was written');

/* ---------- 3. the limits held ---------- */
const admin = (path) => fetch(`${BASE}${path}`, {headers: {'x-seller-passphrase': PASS}}).then((r) => r.json());
const events = await admin('/api/admin/events?days=1');
ok(events.total > 0, `the collector recorded ${events.total} events out of 1000 sent`);
ok(events.total <= 60, `the per-address limit stopped the burst at ${events.total} events (limit 60 per hour)`);
ok(events.counts.store_view > 0 && events.counts.product_view > 0, 'both event types are counted in the aggregate');
eq(events.products['restock-desk'] > 0, true, 'the product counter is kept');
ok(Boolean(events.sampling?.note), 'the response says whether the figures are exact or estimates');

/* ---------- 4. ordering still works after the burst ---------- */
const order = await post('/api/orders', {
  items: [{slug: 'restock-desk', qty: 1}],
  customer: {name: 'سلمى محمود', phone: '01000000009', email: 'salma@example.com'},
});
eq(order.status, 201, 'an order can still be created after 200 rapid measurement requests');
const created = await order.json();
ok(/^DE-\d{6}-[A-Z0-9]{4}$/.test(created.reference || ''), `the order has its reference (${created.reference})`);

const confirm = (reference) => post('/api/admin/confirm', {reference}, {'x-seller-passphrase': PASS});
const first = await confirm(created.reference);
eq(first.status, 200, 'the payment can be confirmed');
const firstBody = await first.json();
ok(Boolean(firstBody.download?.link), 'the confirm returns the buyer download link');
eq(firstBody.alreadyConfirmed, false, 'the first confirm is not marked as a repeat');

/* ---------- 5. the repeat confirm is the same success ---------- */
const second = await confirm(created.reference);
eq(second.status, 200, 'a repeat confirm answers 200, not 409 cannot-pay-from-paid');
const secondBody = await second.json();
eq(secondBody.state, 'paid', 'the order is paid');
eq(secondBody.alreadyConfirmed, true, 'the repeat is reported as already confirmed');
eq(secondBody.download?.link, firstBody.download?.link, 'the repeat returns the same download link the buyer already holds');
eq(secondBody.payment.confirmedAt, firstBody.payment.confirmedAt, 'the confirmation time is not rewritten');

/* ---------- cleanup: the QA order leaves nothing behind ---------- */
const cancelled = await post('/api/admin/cancel', {reference: created.reference}, {'x-seller-passphrase': PASS});
eq(cancelled.status, 200, 'the QA order is cancelled through the cancel endpoint');
const cancelBody = await cancelled.json();
eq(cancelBody.state, 'cancelled', 'the QA order is cancelled, so it adds no revenue and no pending amount');

server.close();
console.log(`PASS ${checks} measurement-quota checks: 200 rapid requests cost ${trackWrites} KV writes and ${events.total} recorded events, no per-event keys, ordering still works, and a repeated confirm returns the same link instead of 409`);
