// The guards that stop the store being used by someone who is not a buyer.
//
// Order creation is a write: it spends KV writes and puts a stranger in the panel.
// It accepts JSON only, from this origin, so a page on another site cannot post one.
// The seller gate's per-client counter reads cf-connecting-ip; a caller that can set
// its own address header cannot get past the account-wide counter, which is the
// property this suite pins down.
import assert from 'node:assert/strict';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'abuse-pass';
let nextPort = 8100 + Math.floor(Math.random() * 150);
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
const {server, base} = await listen({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'abuse-secret'});
// Each accepted order is a different buyer: the same cart from the same person a
// second time is now answered as a duplicate instead of being written again, and
// this suite is about origins, not about that.
let buyer = 0;
const order = (headers, body) => {
  buyer += 1;
  const payload = body || {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone: `010000000${String(buyer).padStart(2, '0')}`}};
  return fetch(`${base}/api/orders`, {method: 'POST', headers, body: JSON.stringify(payload)});
};

const asForm = await order({'content-type': 'text/plain'});
eq(asForm.status, 415, 'an order posted as text/plain is refused, so a cross-site form cannot send one');

const crossSite = await order({'content-type': 'application/json', origin: 'https://evil.example'});
eq(crossSite.status, 403, 'an order from another origin is refused');

const sameSite = await order({'content-type': 'application/json', origin: base});
eq(sameSite.status, 201, 'an order from the site itself is accepted');

const noOrigin = await order({'content-type': 'application/json'});
eq(noOrigin.status, 201, 'a request with no origin header (a test, or a server) is accepted');

const emptyJson = await order({'content-type': 'application/json'}, {});
ok(emptyJson.status === 400, `an empty cart is still a 400 (${emptyJson.status})`);

// The gate's per-client counter trusts cf-connecting-ip. A caller that rotates
// x-forwarded-for instead cannot escape the account-wide counter.
const gateStore = memoryKV();
const gateServer = await listen({ORDERS: gateStore, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'abuse-secret'});
const codes = [];
for (let i = 0; i < 65; i += 1) {
  const response = await fetch(`${gateServer.base}/api/admin/summary`, {headers: {'x-seller-passphrase': 'wrong', 'x-forwarded-for': `10.7.7.${i}`}});
  codes.push(response.status);
}
const firstThrottle = codes.indexOf(429);
ok(firstThrottle > 0, `the account-wide counter closes the door after ${firstThrottle} attempts however the caller labels itself`);
eq(codes.at(-1), 429, 'and it stays closed');
const stillClosed = await fetch(`${gateServer.base}/api/admin/summary`, {headers: {'x-seller-passphrase': PASS, 'cf-connecting-ip': '10.6.6.6'}});
eq(stillClosed.status, 200, 'a fresh client with the right passphrase still gets in: the counter closes the door on guesses, never on the owner');
const stillGuessing = await fetch(`${gateServer.base}/api/admin/summary`, {headers: {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': '10.6.6.7'}});
eq(stillGuessing.status, 429, 'while another guess from a fresh address meets the account-wide door');

gateServer.server.close();
server.close();
console.log(`PASS ${checks} abuse-guard checks: orders are JSON-only and same-origin, and the seller gate's account-wide counter holds even when a caller sets its own address header`);
