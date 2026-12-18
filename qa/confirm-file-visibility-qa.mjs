// A confirmation must not announce a link the store cannot serve yet.
//
// The store is KV: a write reaches every colo in up to a minute. So a package
// uploaded a moment before the seller confirms can be invisible to the copy of the
// store the confirmation reads, and the buyer's page reads that same copy. Before
// this fix the buyer got «مدفوع — الرابط جاهز» over a «الملف بيتجهز» block with no
// download button.
//
// The fix: the confirmation waits for the file record to be readable, bounded, before
// it writes the paid state; the upload waits the same way before it records that the
// order has its own package. The buyer's page keeps its 15-second refresh as the
// backstop for a store slower than the window, which is the second case here.
import assert from 'node:assert/strict';
import {createServer, memoryKV} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

/* A KV that can hide the package index record, the way a colo that has not caught up
   hides it. Everything else is the ordinary in-memory store. */
const flakyIndex = (kv) => {
  let hidden = 0;
  let forever = false;
  let hiddenReads = 0;
  return {
    ...kv,
    hideNext(n) { hidden = n; forever = false; },
    hideForever() { forever = true; },
    reveal() { hidden = 0; forever = false; },
    hiddenReads: () => hiddenReads,
    async get(key) {
      if (String(key).startsWith('files:index:') && (forever || hidden > 0)) {
        if (hidden > 0) hidden -= 1;
        hiddenReads += 1;
        return null;
      }
      return kv.get(key);
    },
  };
};

const PASS = 'confirm-visibility-pass';
const port = 9950 + Math.floor(Math.random() * 40);
const BASE = `http://127.0.0.1:${port}`;
const store = flakyIndex(memoryKV());
/* No FILES binding: this is the zero-cost deployment's shape, where a package is a KV
   value with an index record beside it, and that index is what a colo can miss. */
const {server} = createServer({ORDERS: store, FILES: null, SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'confirm-visibility-secret'});
await new Promise((r) => server.listen(port, '127.0.0.1', r));

const seller = {'x-seller-passphrase': PASS};
const place = async (phone, email) => {
  const response = await fetch(`${BASE}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone, email}})});
  return response.json();
};
const upload = async (reference) => {
  const response = await fetch(`${BASE}/api/admin/upload?ref=${reference}`, {method: 'PUT', headers: {...seller, 'content-type': 'application/zip'}, body: 'PACKAGE-BYTES'});
  return {status: response.status, body: await response.json().catch(() => null)};
};
const confirm = async (reference) => {
  const started = Date.now();
  const response = await fetch(`${BASE}/api/admin/confirm`, {method: 'POST', headers: {...seller, 'content-type': 'application/json'}, body: JSON.stringify({reference})});
  return {status: response.status, body: await response.json(), ms: Date.now() - started};
};
const buyerView = async (order) => {
  const response = await fetch(`${BASE}/api/orders?ref=${order.reference}&token=${order.buyerToken}`);
  return {status: response.status, body: await response.json()};
};

/* ---------- 1. a store that catches up inside the window ---------- */
{
  const order = await place('01000000101', 'catchup@example.com');
  ok(order.reference, 'an order is placed');
  const up = await upload(order.reference);
  eq(up.status, 200, 'the package is uploaded');
  eq(up.body.ready, true, 'and the upload itself reports the file ready');

  store.hideNext(2);
  const paid = await confirm(order.reference);
  eq(paid.status, 200, 'the confirmation goes through');
  eq(paid.body.state, 'paid', 'the order is paid');
  eq(paid.body.download.ready, true, 'and the link is announced only with the file readable');
  ok(paid.ms >= 200, `the confirmation waited for the store instead of answering on a stale read (${paid.ms} ms)`);
  ok(store.hiddenReads() >= 2, `the stale reads really happened (${store.hiddenReads()} hidden)`);
  const view = await buyerView(order);
  eq(view.body.download.ready, true, 'the buyer page sees the file ready straight away');
  const file = await fetch(view.body.download.link);
  eq(file.status, 200, 'and the link serves the package');
}

/* ---------- 2. a store slower than the window: bounded, and the refresh covers it ---------- */
{
  const order = await place('01000000102', 'slow@example.com');
  store.hideForever();
  const up = await upload(order.reference);
  eq(up.status, 200, 'the upload still stores the bytes when the index is not readable');
  const paid = await confirm(order.reference);
  eq(paid.status, 200, 'the confirmation still completes');
  eq(paid.body.state, 'paid', 'the order is paid either way: a slow store never blocks a sale');
  eq(paid.body.download.ready, false, 'and it does not claim the file is ready');
  ok(Boolean(paid.body.warning), 'the seller is told the file is not readable yet');
  ok(paid.ms < 4000, `the wait is bounded, not a stall (${paid.ms} ms)`);
  const stale = await buyerView(order);
  eq(stale.body.download.ready, false, 'the buyer page shows the preparing state, as designed');

  store.reveal();
  const caughtUp = await buyerView(order);
  eq(caughtUp.body.download.ready, true, 'and the page refresh picks the file up once the store catches up');
  const file = await fetch(caughtUp.body.download.link);
  eq(file.status, 200, 'the link works at that point');
}

/* ---------- 3. a repeat confirmation keeps answering the same success ---------- */
{
  const order = await place('01000000103', 'repeat@example.com');
  await upload(order.reference);
  const first = await confirm(order.reference);
  const second = await confirm(order.reference);
  eq(first.status, 200, 'the first confirmation succeeds');
  eq(second.status, 200, 'a repeat is the same success, not a conflict');
  eq(second.body.alreadyConfirmed, true, 'and says it was already confirmed');
  eq(second.body.download.link, first.body.download.link, 'with the same link');
}

server.close();
console.log(`PASS ${checks} confirm-visibility checks: the link is announced only with the file readable, a slow store is bounded and covered by the page refresh, and a repeat confirmation is the same success`);
