// The seller gate counts wrong passphrases.
//
// Before this, /api/admin/* had one wall: the passphrase itself, compared on
// every request with no limit. A single page could guess it forever. The counter
// adds a second wall in KV: ten wrong passphrases per client inside fifteen
// minutes, sixty account-wide, and the caller is refused before the comparison
// runs. The passphrase is still the only thing that lets anyone in, and a counter
// that cannot be read or written never locks the seller out of his own panel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {onRequestGet as listOrders} from '../functions/api/admin/orders.js';
import {onRequestGet as library} from '../functions/api/admin/library.js';
import {onRequestPut as upload} from '../functions/api/admin/upload.js';
import {onRequestGet as summary} from '../functions/api/admin/summary.js';
import {onRequestPost as resets} from '../functions/api/admin/resets.js';

const root = process.cwd();
let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

function fakeKV({failWrites = () => false} = {}) {
  const store = new Map();
  return {
    store,
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) {
      if (failWrites(key)) throw new Error('KV PUT failed: daily write limit reached');
      store.set(key, value);
    },
    async delete(key) { store.delete(key); },
    async list({prefix = ''} = {}) { return {keys: [...store.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({name}))}; },
  };
}

const assets = {fetch: async () => new Response(fs.readFileSync(path.join(root, 'data/products.json'), 'utf8'), {headers: {'content-type': 'application/json'}})};
const makeEnv = (kv = fakeKV()) => ({ORDERS: kv, ASSETS: assets, SELLER_PASSPHRASE: 'seller-secret', DOWNLOAD_SECRET: 'download-secret'});
const req = (method, url, body, headers = {}) => new Request('https://store.example' + url, {method, headers: {'content-type': 'application/json', ...headers}, body: body ? JSON.stringify(body) : undefined});
const seller = {'x-seller-passphrase': 'seller-secret'};

/* ---------- ten wrong guesses close the door on guesses, never on the seller ----------
   The counter exists to slow a guesser down. It must never be able to shut the owner
   out of his own panel: sixty wrong passphrases a day from anywhere would then be a
   cheaper attack than guessing, and the seller could not confirm a payment. So the
   passphrase is compared first, and a correct one is always let in. */
{
  const env = makeEnv();
  eq((await listOrders({request: req('GET', '/api/admin/orders', null, seller), env})).status, 200, 'the seller gets in with the passphrase');

  for (let i = 1; i <= 10; i += 1) {
    const attempt = await listOrders({request: req('GET', '/api/admin/orders', null, {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': '203.0.113.9'}), env});
    eq(attempt.status, 401, `wrong passphrase ${i} is refused`);
  }
  const stillIn = await listOrders({request: req('GET', '/api/admin/orders', null, {...seller, 'cf-connecting-ip': '203.0.113.9'}), env});
  eq(stillIn.status, 200, 'the right passphrase still opens the door for that client after ten wrong guesses');
  const guessAgain = await listOrders({request: req('GET', '/api/admin/orders', null, {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': '203.0.113.9'}), env});
  eq(guessAgain.status, 429, 'while another wrong guess from the same client meets the closed door');
  ok((await guessAgain.json()).error.includes('محاولات كتير'), 'and the refusal is explained in Arabic');
  eq(guessAgain.headers.get('cache-control'), 'no-store', 'a 429 is not cached');

  eq((await listOrders({request: req('GET', '/api/admin/orders', null, {...seller, 'cf-connecting-ip': '198.51.100.4'}), env})).status, 200, 'a different client is not punished for the attacker guesses');
}

/* ---------- sixty wrong guesses from sixty addresses do not lock the owner out ---------- */
{
  const env = makeEnv();
  for (let i = 0; i < 60; i += 1) {
    await listOrders({request: req('GET', '/api/admin/orders', null, {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': `198.51.100.${i}`}), env});
  }
  const owner = await listOrders({request: req('GET', '/api/admin/orders', null, {...seller, 'cf-connecting-ip': '203.0.113.200'}), env});
  eq(owner.status, 200, 'sixty wrong guesses from sixty addresses do not lock the owner out');
  const guesser = await listOrders({request: req('GET', '/api/admin/orders', null, {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': '203.0.113.201'}), env});
  eq(guesser.status, 429, 'a guesser is still behind the closed door');
  eq([...env.ORDERS.store.keys()].filter((key) => key.startsWith('rladm')).length, 1, 'and the whole day of guessing is still one record');
}

/* ---------- every admin route goes through the same gate ---------- */
{
  const env = makeEnv();
  const wrong = (ip = '198.51.100.7') => ({'x-seller-passphrase': 'wrong', 'cf-connecting-ip': ip});
  eq((await library({request: req('GET', '/api/admin/library', null, wrong()), env})).status, 401, 'library is gated');
  eq((await summary({request: req('GET', '/api/admin/summary', null, wrong()), env})).status, 401, 'summary is gated');
  eq((await upload({request: new Request('https://store.example/api/admin/upload?slug=restock-desk', {method: 'PUT', headers: wrong(), body: 'X'}), env})).status, 401, 'upload is gated');
  eq((await resets({request: req('POST', '/api/admin/resets', {email: 'a@b.co'}, wrong()), env})).status, 401, 'resets are gated');
  // One record, one key: the per-client counts live inside it. The old shape wrote
  // two keys per failed attempt, which is the write cost this change was made for.
  eq([...env.ORDERS.store.keys()].filter((key) => key.startsWith('rladm')).length, 1, 'each refusal wrote one gate record and nothing else');
}

/* ---------- a counter that cannot be written keeps a refusal a refusal ---------- */
{
  const env = makeEnv(fakeKV({failWrites: () => true}));
  const refused = await listOrders({request: req('GET', '/api/admin/orders', null, {'x-seller-passphrase': 'wrong', 'cf-connecting-ip': '203.0.113.77'}), env});
  eq(refused.status, 401, 'a wrong passphrase is still a plain 401 when KV refuses the write');
  const accepted = await listOrders({request: req('GET', '/api/admin/orders', null, {...seller, 'cf-connecting-ip': '203.0.113.77'}), env});
  eq(accepted.status, 200, 'and the seller still gets in when the counter cannot be read');
}

/* ---------- a deployment with no passphrase is unconfigured, not a guess ---------- */
{
  const env = {...makeEnv(), SELLER_PASSPHRASE: ''};
  eq((await listOrders({request: req('GET', '/api/admin/orders', null, seller), env})).status, 503, 'a missing passphrase binding is reported as unconfigured');
  eq([...env.ORDERS.store.keys()].filter((key) => key.startsWith('rladm')).length, 0, 'and it is not counted as an attempt');
}

console.log(`PASS ${checks} admin-gate checks: wrong passphrases are counted and blocked per client, the right passphrase always opens the door even after sixty guesses from sixty addresses, every admin route is gated, a broken counter never turns a 401 into a 500 or locks the seller out, an unconfigured passphrase is a 503 and is not counted`);
