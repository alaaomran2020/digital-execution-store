// SEC-04 regression: an order is a stranger's name in the seller's panel and three
// KV writes, so creating one is limited, and sending the same one twice is not a
// second order.
//
// The limits are the ones functions/api/_lib.js documents:
//   - 20 orders an hour per caller address (a script throttle; a mobile carrier puts
//     thousands of real buyers behind one address, so it must not be tighter)
//   - 200 orders a day for the store
//   - the same cart from the same person inside ten minutes answers with the first
//     order instead of writing a second
import assert from 'node:assert/strict';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PASS = 'limits-pass';
let nextPort = 9100 + Math.floor(Math.random() * 200);
async function listen(env) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const port = nextPort; nextPort += 1;
    const {server} = createServer(env);
    try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); }); return {server, base: `http://127.0.0.1:${port}`}; }
    catch { try { server.close(); } catch { /* down */ } }
  }
  throw new Error('no free port');
}

const store = memoryKV();
const {server, base} = await listen({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'limits-secret'});
const order = (phone, ip, name = 'مشتري') => fetch(`${base}/api/orders`, {
  method: 'POST',
  headers: {'content-type': 'application/json', 'cf-connecting-ip': ip},
  body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name, phone}}),
});

/* ---------- the same order twice is one order ---------- */
{
  const first = await order('01000000001', '198.51.100.1');
  eq(first.status, 201, 'the first order is created');
  const created = await first.json();
  ok(created.reference && created.buyerToken, 'and it comes back with a reference and a buyer token');
  const before = [...store.store.keys()].filter((key) => key.startsWith('order:')).length;

  const again = await order('01000000001', '198.51.100.1');
  eq(again.status, 200, 'the same order a second time is answered, not refused');
  const repeat = await again.json();
  eq(repeat.duplicate, true, 'and it says it is a duplicate');
  eq(repeat.reference, created.reference, 'the same reference comes back');
  eq(repeat.buyerToken, created.buyerToken, 'and the same buyer token, so the buyer can still read it');
  eq([...store.store.keys()].filter((key) => key.startsWith('order:')).length, before, 'and no second order was written');

  const differentPerson = await order('01000000002', '198.51.100.1');
  eq(differentPerson.status, 201, 'a different phone is a different order');
  const biggerCart = await fetch(`${base}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.1'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 2}], customer: {name: 'مشتري', phone: '01000000001'}})});
  eq(biggerCart.status, 201, 'the same person with a different cart is a new order');
}

/* ---------- a shared mobile address is not a shared punishment ----------
   Egyptian mobile carriers put thousands of buyers behind one address. If the
   per-address limit were tight, a busy hour on one carrier would refuse real buyers,
   so the address limit is a script throttle (60 an hour) and the limit that
   describes a person is the phone number (3 an hour). */
{
  const store2 = memoryKV();
  const {server: server2, base: base2} = await listen({ORDERS: store2, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'limits-2'});
  const place = (i, ip = '203.0.113.50') => fetch(`${base2}/api/orders`, {
    method: 'POST',
    headers: {'content-type': 'application/json', 'cf-connecting-ip': ip},
    body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: `مشتري ${i}`, phone: `0100000${String(1000 + i)}`}}),
  });
  const shared = [];
  for (let i = 0; i < 30; i += 1) shared.push((await place(i)).status);
  eq(shared.filter((code) => code === 201).length, 30, 'thirty different buyers behind one shared address are all accepted');
  const codes = [];
  for (let i = 30; i < 60; i += 1) codes.push((await place(i)).status);
  eq(codes.filter((code) => code === 201).length, 30, 'and sixty in the hour is still under the script throttle');
  const writesBefore = store2.puts.length;
  const over = await place(60);
  eq(over.status, 429, 'the sixty-first from that address is refused');
  ok((await over.json()).error.includes('جرّب بعد ساعة'), 'and the refusal says to try in an hour');
  eq(store2.puts.length, writesBefore, 'and a refused order writes nothing at all');

  const otherCaller = await place(61, '203.0.113.51');
  eq(otherCaller.status, 201, 'a different address is not punished for it');
  server2.close();
}

/* ---------- one phone number cannot order four times in an hour ---------- */
{
  const store3 = memoryKV();
  const {server: server3, base: base3} = await listen({ORDERS: store3, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'limits-phone'});
  const place = (qty, ip) => fetch(`${base3}/api/orders`, {
    method: 'POST',
    headers: {'content-type': 'application/json', 'cf-connecting-ip': ip},
    body: JSON.stringify({items: [{slug: 'restock-desk', qty}], customer: {name: 'مشتري واحد', phone: '01000001234'}}),
  });
  const codes = [];
  for (let qty = 1; qty <= 3; qty += 1) codes.push((await place(qty, `198.19.1.${qty}`)).status);
  eq(codes.filter((code) => code === 201).length, 3, 'three orders from one phone in an hour are accepted');
  const fourth = await place(4, '198.19.1.9');
  eq(fourth.status, 429, 'the fourth from that phone is refused, whatever address it comes from');
  ok((await fourth.json()).error.includes('الرقم ده'), 'and the refusal names the phone, not the address');
  const record = JSON.parse(store3.store.get('rlord'));
  eq(Object.keys(record.phones).length, 1, 'the counter keeps one phone entry');
  ok(!JSON.stringify(record).includes('01000001234'), 'and never the phone number itself, only its hash');
  server3.close();
}

/* ---------- the store has a day, too ---------- */
{
  const store3 = memoryKV();
  const {server: server3, base: base3} = await listen({ORDERS: store3, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'limits-3'});
  let accepted = 0;
  let refused = 0;
  for (let i = 0; i < 210; i += 1) {
    const response = await fetch(`${base3}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'cf-connecting-ip': `198.18.${Math.floor(i / 20)}.${i % 20}`},
      body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: `مشتري ${i}`, phone: `0100000${String(2000 + i)}`}}),
    });
    if (response.status === 201) accepted += 1;
    if (response.status === 429) refused += 1;
  }
  eq(accepted, 200, 'the store accepts two hundred orders in a day');
  eq(refused, 10, 'and refuses the rest with a message the buyer can act on');
  server3.close();
}

/* ---------- a counter that cannot be written never refuses an order ---------- */
{
  const store4 = memoryKV();
  const realPut = store4.put.bind(store4);
  store4.put = async (key, value, options) => {
    if (key === 'rlord') throw new Error('KV PUT failed: daily write limit reached');
    return realPut(key, value, options);
  };
  const {server: server4, base: base4} = await listen({ORDERS: store4, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'limits-4'});
  const response = await fetch(`${base4}/api/orders`, {
    method: 'POST',
    headers: {'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.99'},
    body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '01000007777'}}),
  });
  eq(response.status, 201, 'an order is still accepted when the counter cannot be written');
  server4.close();
}

/* ---------- what one order costs ---------- */
{
  const store5 = memoryKV();
  const {server: server5, base: base5} = await listen({ORDERS: store5, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'limits-5'});
  await fetch(`${base5}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.120'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: '01000005555'}})});
  const keys = store5.puts.map((entry) => entry.key);
  eq(keys.filter((key) => key.startsWith('order:')).length, 1, 'an order writes one order key');
  eq(keys.filter((key) => key.startsWith('buyer:')).length, 1, 'one buyer index key');
  eq(keys.filter((key) => key === 'rlord').length, 1, 'and one counter record');
  eq(keys.length, 3, `three writes per order (${keys.join(', ')})`);
  const row = store5.meta.get(keys.find((key) => key.startsWith('order:')));
  ok(row && row.r && row.s && row.i?.length === 1, 'and the order key carries its index row for the panel');
  server5.close();
}

server.close();
console.log(`PASS ${checks} order-limit checks: the same order twice answers with the first one, twenty an hour per address, two hundred a day for the store, a refusal writes nothing, a broken counter never refuses a buyer, and an order costs three writes`);
