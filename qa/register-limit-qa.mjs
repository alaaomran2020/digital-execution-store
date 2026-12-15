// The sign-up rate limit has to actually count something.
//
// It used to increment the counter only after the duplicate-email check, so a
// repeated sign-up for an existing address answered 409 and was never counted:
// the fifth-attempt limit could never be reached, and the form could be used to
// hammer the server (and the password KDF) without limit. These checks hold the
// counter to the behaviour it claims.
import assert from 'node:assert/strict';
import {createServer, memoryKV} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const orders = memoryKV();
const {server} = createServer({ORDERS: orders, SELLER_PASSPHRASE: 'limit-pass', DOWNLOAD_SECRET: 'limit-secret'});
const port = 6600 + Math.floor(Math.random() * 200);
await new Promise((r) => server.listen(port, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${port}`;
const signUp = (email, password = 'GoodPass123') => fetch(`${BASE}/api/auth/register`, {
  method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email, password, name: 'مستخدم'}),
});

const first = await signUp('limit@example.com');
eq(first.status, 201, 'a fresh address registers');

const duplicates = [];
for (let i = 0; i < 4; i += 1) duplicates.push((await signUp('limit@example.com')).status);
eq(duplicates.join(','), '409,409,409,409', 'four repeats on the same address are refused as duplicates');

const bucket = orders.store.get('rl:register:limit@example.com');
ok(Boolean(bucket), 'the attempt counter exists for that address');
eq(JSON.parse(bucket).count, 5, 'every attempt was counted, duplicates included');

const sixth = await signUp('limit@example.com');
eq(sixth.status, 429, 'the sixth attempt inside the window is refused with 429');
const body = await sixth.json();
ok(String(body.error).includes('محاولات كتير'), 'and it says to try later, nothing about the account');

const other = await signUp('someone-else@example.com');
eq(other.status, 201, 'a different address is not locked out by that counter');

const beforeWeak = JSON.parse(orders.store.get('rl:register:weak@example.com') || '{"count":0}').count;
const weak = await signUp('weak@example.com', 'short');
eq(weak.status, 400, 'a password that breaks the rule is refused');
const afterWeak = JSON.parse(orders.store.get('rl:register:weak@example.com') || '{"count":0}').count;
eq(afterWeak, beforeWeak, 'and a request refused before the counter is not counted');

const signIn = await fetch(`${BASE}/api/auth/login`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email: 'limit@example.com', password: 'GoodPass123'})});
eq(signIn.status, 200, 'the throttled address can still sign in with its real password');

server.close();
console.log(`PASS ${checks} sign-up limit checks: duplicates are counted, the sixth attempt is refused, another address is unaffected, a weak password is not counted, and the account still signs in`);
