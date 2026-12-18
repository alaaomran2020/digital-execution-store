// Accounts: register, login, sessions, «طلباتي», and the one-time reset.
// Runs the real handlers through the local dev server, over HTTP, with cookies
// handled the way a browser handles them.
import assert from 'node:assert/strict';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const PORT = 4900 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'accounts-seller-pass';
const {server, env} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'accounts-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const cookieFrom = (response) => {
  const raw = response.headers.get('set-cookie') || '';
  const match = raw.match(/de_session=([^;]*)/);
  return match ? `de_session=${match[1]}` : '';
};
const call = async (path, {method = 'GET', body, cookie, headers = {}} = {}) => {
  const response = await fetch(BASE + path, {
    method,
    headers: {'content-type': 'application/json', ...(cookie ? {cookie} : {}), ...headers},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return {status: response.status, body: parsed, headers: response.headers, cookie: cookieFrom(response)};
};

const email = `buyer${Date.now()}@example.com`;
const password = 'Goodpass123';

/* ---------- register ---------- */
let res = await call('/api/auth/register', {method: 'POST', body: {email, password: 'short', name: 'عميل'}});
eq(res.status, 400, 'a short password is refused');
res = await call('/api/auth/register', {method: 'POST', body: {email: 'not-an-email', password}});
eq(res.status, 400, 'a malformed email is refused');
res = await call('/api/auth/register', {method: 'POST', body: {email, password: 'allletters'}});
eq(res.status, 400, 'a password with no digits is refused');

res = await call('/api/auth/register', {method: 'POST', body: {email, password, name: 'عميل تجربة'}});
eq(res.status, 201, 'a valid registration is accepted');
const buyerCookie = res.cookie;
ok(buyerCookie.startsWith('de_session='), 'registration returns a session cookie');
const setCookie = res.headers.get('set-cookie') || '';
ok(/HttpOnly/i.test(setCookie), 'the session cookie is HttpOnly');
ok(/SameSite=Lax/i.test(setCookie), 'the session cookie is SameSite=Lax');
ok(/Secure/i.test(setCookie), 'the session cookie is Secure');
ok(!JSON.stringify(res.body).includes(password), 'the response never echoes the password');

res = await call('/api/auth/register', {method: 'POST', body: {email, password}});
eq(res.status, 409, 'the same email cannot register twice');

/* ---------- the password is stored hashed ---------- */
const stored = JSON.parse(await env.ORDERS.get(`user:${email}`));
eq(stored.password.algo, 'pbkdf2-sha256', 'the stored password uses PBKDF2-SHA256');
/* The count is bounded from both sides now. The upper bound is measured, not a
   preference: on this deployment a single PBKDF2-SHA256 hash fails with error
   1101 above 100,000 iterations, so anything above that can never work however
   much stronger it looks on paper. The lower bound keeps it from drifting down
   to a token value. See functions/api/_auth.js for the measurements. */
ok(stored.password.iterations >= 50000 && stored.password.iterations <= 100000,
  `the iteration count fits the measured CPU ceiling (${stored.password.iterations})`);
ok(!JSON.stringify(stored).includes(password), 'the plain password appears nowhere in storage');
ok(stored.password.salt.length >= 20 && stored.password.hash.length >= 40, 'salt and hash are both stored');

/* ---------- login ---------- */
res = await call('/api/auth/login', {method: 'POST', body: {email, password: 'Wrongpass123'}});
eq(res.status, 401, 'a wrong password is refused');
eq(res.body.error, 'البريد أو كلمة السر غلط', 'the refusal does not say which part was wrong');
res = await call('/api/auth/login', {method: 'POST', body: {email: 'nobody@example.com', password}});
eq(res.status, 401, 'an unknown account gets the same answer');
eq(res.body.error, 'البريد أو كلمة السر غلط', 'and the same wording, so accounts cannot be enumerated');

res = await call('/api/auth/login', {method: 'POST', body: {email, password}});
eq(res.status, 200, 'the right password logs in');
const session = res.cookie;

/* ---------- me ---------- */
res = await call('/api/auth/me');
eq(res.status, 401, 'me without a session is refused');
res = await call('/api/auth/me', {cookie: session});
eq(res.status, 200, 'me with a session answers');
eq(res.body.user.email, email, 'me returns the right account');
ok(!('password' in res.body.user), 'me never returns the password record');

/* ---------- an order shows up in «طلباتي» ---------- */
const order = await call('/api/orders', {method: 'POST', body: {items: [{slug: 'restock-desk', qty: 1}], customer: {name: 'عميل تجربة', phone: '01000000001', email}}});
eq(order.status, 201, 'an order is created for the signed-in buyer');
res = await call('/api/auth/me', {cookie: session});
eq(res.body.orders.length, 1, 'the order is attached to the account');
eq(res.body.orders[0].reference, order.body.reference, 'and it is the same order');
eq(res.body.orders[0].paid, false, 'an unpaid order is not shown as paid');
eq(res.body.orders[0].downloadLink, null, 'an unpaid order has no download link in the account either');

await call('/api/admin/confirm', {method: 'POST', body: {reference: order.body.reference}, headers: {'x-seller-passphrase': PASS}});
await fetch(`${BASE}/api/admin/upload?ref=${encodeURIComponent(order.body.reference)}`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'ACCOUNT-FILE'});
res = await call('/api/auth/me', {cookie: session});
eq(res.body.orders[0].paid, true, 'after confirmation the account shows the order as paid');
ok(String(res.body.orders[0].downloadLink).includes('/api/download'), 'and hands back a download link');
const file = await fetch(BASE + res.body.orders[0].downloadLink);
eq(file.status, 200, 'that link downloads');
eq(await file.text(), 'ACCOUNT-FILE', 'and it is the right file');

/* ---------- an order placed before the account existed ---------- */
const secondEmail = `late${Date.now()}@example.com`;
await call('/api/orders', {method: 'POST', body: {items: [{slug: 'freelancer-business-os', qty: 1}], customer: {name: 'عميل تاني', phone: '01000000002', email: secondEmail}}});
res = await call('/api/auth/register', {method: 'POST', body: {email: secondEmail, password}});
const lateCookie = res.cookie;
res = await call('/api/auth/login', {method: 'POST', body: {email: secondEmail, password}});
res = await call('/api/auth/me', {cookie: res.cookie});
eq(res.body.orders.length, 1, 'an order placed before sign-up is found at login');

/* ---------- logout ---------- */
res = await call('/api/auth/logout', {method: 'POST', cookie: session});
eq(res.status, 200, 'logout answers');
ok(/Max-Age=0/.test(res.headers.get('set-cookie') || ''), 'logout clears the cookie');
res = await call('/api/auth/me', {cookie: session});
eq(res.status, 401, 'the old session no longer works after logout');

/* ---------- reset ---------- */
res = await call('/api/auth/reset-request', {method: 'POST', body: {email: 'nobody@example.com'}});
eq(res.status, 200, 'a reset request for an unknown address looks the same as a real one');
res = await call('/api/admin/resets', {method: 'GET'});
eq(res.status, 401, 'the reset list is seller-only');
res = await call('/api/admin/resets', {method: 'POST', body: {email}});
eq(res.status, 401, 'issuing a reset link is seller-only');

res = await call('/api/admin/resets', {method: 'POST', body: {email}, headers: {'x-seller-passphrase': PASS}});
eq(res.status, 200, 'the seller can issue a reset link');
const resetLink = res.body.link;
ok(/^\/reset\/\?t=/.test(resetLink), 'the link points at the reset page');
const token = new URL('http://x' + resetLink).searchParams.get('t');
ok(!(await env.ORDERS.get(`reset:${token}`)), 'the plain reset token is not what is stored');

res = await call('/api/auth/reset-complete', {method: 'POST', body: {token, password: 'weak'}});
eq(res.status, 400, 'a weak new password is refused');
res = await call('/api/auth/reset-complete', {method: 'POST', body: {token: 'not-a-token', password: 'Newpass123'}});
eq(res.status, 410, 'an unknown token is refused');
res = await call('/api/auth/reset-complete', {method: 'POST', body: {token, password: 'Newpass123'}});
eq(res.status, 200, 'the reset link works');
res = await call('/api/auth/reset-complete', {method: 'POST', body: {token, password: 'Newpass456'}});
eq(res.status, 410, 'the same link cannot be used twice');

res = await call('/api/auth/me', {cookie: session});
eq(res.status, 401, 'a password reset ends the sessions that were open');
res = await call('/api/auth/login', {method: 'POST', body: {email, password}});
eq(res.status, 401, 'the old password stops working');
res = await call('/api/auth/login', {method: 'POST', body: {email, password: 'Newpass123'}});
eq(res.status, 200, 'the new password works');

/* ---------- brute force ---------- */
const target = `brute${Date.now()}@example.com`;
await call('/api/auth/register', {method: 'POST', body: {email: target, password}});
let limited = false;
for (let i = 0; i < 12; i += 1) {
  const attempt = await call('/api/auth/login', {method: 'POST', body: {email: target, password: 'Wrongpass999'}});
  if (attempt.status === 429) { limited = true; break; }
}
ok(limited, 'repeated wrong passwords are rate limited');

console.log(`PASS ${checks} account checks: hashed passwords, session cookie flags, no account enumeration, orders in the account before and after sign-up, logout revokes, one-time reset that ends sessions, rate limiting`);
server.close();
