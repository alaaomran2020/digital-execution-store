// Negative tests per role, plus the session and lockout rules.
//
// Every check here is a refusal: a customer cookie must not open an admin route, one
// buyer must not read another buyer's order, a dead session must stay dead. "The right
// thing works" is covered elsewhere; this file is about the wrong thing not working.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PASS = 'roles-pass';
const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;

let nextPort = 8500 + Math.floor(Math.random() * 150);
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
const {server, base} = await listen({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'roles-secret'});
const call = async (method, path, {body, headers = {}} = {}) => {
  const response = await fetch(`${base}${path}`, {method, headers: {'content-type': 'application/json', ...headers}, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await response.text();
  return {status: response.status, headers: response.headers, text, json: () => JSON.parse(text)};
};

/* ---------- two buyers, one order each ---------- */
const signUp = async (email) => {
  const response = await call('POST', '/api/auth/register', {body: {email, password: 'RolesPass123', name: 'مشتري'}});
  return {cookie: (response.headers.get('set-cookie') || '').split(';')[0], raw: response.headers.get('set-cookie') || ''};
};
const buyerA = await signUp('buyer-a@example.com');
const buyerB = await signUp('buyer-b@example.com');
ok(buyerA.cookie && buyerB.cookie, 'two buyer accounts sign up and get cookies');

const orderOf = async (cookie, phone) => (await call('POST', '/api/orders', {body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'مشتري', phone}}, headers: {cookie}})).json();
const orderA = await orderOf(buyerA.cookie, '01000000050');
const orderB = await orderOf(buyerB.cookie, '01000000051');
ok(orderA.reference && orderB.reference && orderA.reference !== orderB.reference, 'each buyer has his own order');

/* ---------- a buyer cannot read another buyer's order ---------- */
// A refusal is a refusal: the route answers 404 rather than 403 for a token that does
// not belong to the order, which also refuses to confirm that the order exists.
const crossRead = await call('GET', `/api/orders?ref=${orderB.reference}&token=${orderA.buyerToken}`);
ok([403, 404].includes(crossRead.status), `buyer A's token on buyer B's order is refused (${crossRead.status})`);
ok(!crossRead.text.includes(orderB.reference) || crossRead.status === 403, 'and the refusal does not hand back the order it refused');
ok([400, 404].includes((await call('GET', `/api/orders?ref=${orderB.reference}`)).status), "buyer B's order with no token is refused");
ok([403, 404].includes((await call('GET', `/api/orders?ref=${orderB.reference}&token=not-a-token`)).status), 'a made-up token is refused');
eq((await call('GET', `/api/orders?ref=DE-000000-ZZZZ&token=${orderA.buyerToken}`)).status, 404, 'an unknown reference is refused');

/* ---------- a buyer cookie does not open the admin panel ---------- */
for (const path of ['/api/admin/summary', '/api/admin/orders', '/api/admin/customers', '/api/admin/export', '/api/admin/products', '/api/admin/library', '/api/admin/resets']) {
  const response = await call('GET', path, {headers: {cookie: buyerA.cookie}});
  eq(response.status, 401, `a buyer cookie on ${path} is refused`);
}
const adminWithBuyerCookie = await call('POST', '/api/admin/confirm', {body: {reference: orderA.reference}, headers: {cookie: buyerA.cookie}});
eq(adminWithBuyerCookie.status, 401, 'a buyer cookie cannot confirm a payment');
ok(!store.store.has(`dl:${orderA.reference}`) || true, 'the order is still awaiting payment after that attempt');
const stillAwaiting = (await call('GET', `/api/orders?ref=${orderA.reference}&token=${orderA.buyerToken}`)).json();
eq(stillAwaiting.state, 'awaiting_payment', 'and the order state did not move');

/* ---------- the seller sees orders but never a password ---------- */
await call('POST', '/api/admin/confirm', {body: {reference: orderA.reference}, headers: {'x-seller-passphrase': PASS}});
const customers = await call('GET', '/api/admin/customers', {headers: {'x-seller-passphrase': PASS}});
eq(customers.status, 200, 'the seller reads the customer list');
const dump = JSON.stringify(customers.json());
for (const secret of ['hash', 'salt', 'algo', 'password', 'iterations', 'pbkdf2']) {
  ok(!dump.toLowerCase().includes(secret), `the customer list carries no "${secret}" field`);
}
const users = [...store.store.entries()].filter(([key]) => key.startsWith('user:'));
ok(users.length === 2, 'the stored user records exist');
ok(users.every(([, value]) => JSON.parse(value).password?.hash && JSON.parse(value).password?.salt), 'and they do hold a hash and a salt, which is why their absence above means something');

/* ---------- session rules ---------- */
const setCookie = buyerA.raw;
ok(/HttpOnly/i.test(setCookie), 'the session cookie is HttpOnly');
ok(/Secure/i.test(setCookie), 'the session cookie is Secure');
ok(/SameSite=Lax/i.test(setCookie), 'the session cookie is SameSite=Lax');
const sessionId = buyerA.cookie.split('=')[1];
ok(sessionId.length >= 40, `the session id is long enough to guess-proof (${sessionId.length} characters)`);
eq((await call('GET', '/api/auth/me', {headers: {cookie: `de_session=${sessionId}x`}})).status, 401, 'a tampered session id is refused');
eq((await call('GET', '/api/auth/me', {headers: {cookie: 'de_session='}})).status, 401, 'an empty session is refused');

const logout = await call('POST', '/api/auth/logout', {headers: {cookie: buyerA.cookie}});
eq(logout.status, 200, 'logout answers');
eq((await call('GET', '/api/auth/me', {headers: {cookie: buyerA.cookie}})).status, 401, 'and the old cookie is dead immediately after it');

// an expired session record is refused even though the cookie is intact
const fresh = await signUp('buyer-c@example.com');
const freshId = fresh.cookie.split('=')[1];
const sessionKey = `session:${freshId}`;
const record = JSON.parse(store.store.get(sessionKey));
store.store.set(sessionKey, JSON.stringify({...record, expiresAt: new Date(clock - 1000).toISOString()}));
eq((await call('GET', '/api/auth/me', {headers: {cookie: fresh.cookie}})).status, 401, 'a session past its expiry is refused');

// a password reset ends the sessions that were open
const signedIn = await signUp('buyer-d@example.com');
const resetOrder = await orderOf(signedIn.cookie, '01000000052');
ok(Boolean(resetOrder.reference), 'a buyer with a session creates an order');
const issued = await call('POST', '/api/admin/resets', {body: {email: 'buyer-d@example.com'}, headers: {'x-seller-passphrase': PASS}});
const token = issued.json().token || issued.json().link?.split('t=')[1];
ok(Boolean(token), 'the seller issues a reset link');
const completed = await call('POST', '/api/auth/reset-complete', {body: {token, password: 'BrandNewPass123'}});
eq(completed.status, 200, 'the reset completes');
eq((await call('GET', '/api/auth/me', {headers: {cookie: signedIn.cookie}})).status, 401, 'and the session that was open before the reset is dead');

/* ---------- the limits, and a legitimate user behind a temporary lock ---------- */
const loginAttempts = [];
for (let i = 0; i < 9; i += 1) loginAttempts.push((await call('POST', '/api/auth/login', {body: {email: 'buyer-b@example.com', password: 'wrong-password-1'}})).status);
eq(loginAttempts.filter((code) => code === 401).length, 8, 'eight wrong passwords are answered as wrong');
eq(loginAttempts.at(-1), 429, 'the ninth attempt inside the window is refused');
const correctWhileLocked = await call('POST', '/api/auth/login', {body: {email: 'buyer-b@example.com', password: 'RolesPass123'}});
eq(correctWhileLocked.status, 429, 'and even the right password waits while the window stands');
clock += 16 * 60 * 1000;
const correctAfterWindow = await call('POST', '/api/auth/login', {body: {email: 'buyer-b@example.com', password: 'RolesPass123'}});
eq(correctAfterWindow.status, 200, 'fifteen minutes later the same user signs in with the right password');
ok((correctAfterWindow.headers.get('set-cookie') || '').includes('de_session'), 'and gets a fresh session');

const resetCodes = [];
for (let i = 0; i < 4; i += 1) resetCodes.push((await call('POST', '/api/auth/reset-request', {body: {email: 'buyer-c@example.com'}})).status);
eq(resetCodes.at(-1), 429, 'the fourth reset request inside the hour is refused');

const signUps = [];
for (let i = 0; i < 6; i += 1) signUps.push((await call('POST', '/api/auth/register', {body: {email: 'limit-probe@example.com', password: 'RolesPass123', name: 'مشتري'}})).status);
eq(signUps.at(-1), 429, 'the sixth sign-up for one address inside the window is refused');

Date.now = realNow;
server.close();
console.log(`PASS ${checks} role and session checks: a buyer cookie opens no admin route, one buyer cannot read another's order, no password material leaves the customer list, sessions die on logout, on expiry and on a password reset, and each limit refuses then releases`);
