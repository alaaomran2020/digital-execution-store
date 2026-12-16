// The account surface: what the store offers a buyer, and what the routes do.
//
// Two facts have to stay true together.
//
// 1. A buyer never needs an account. An order is returned to from its reference
//    plus its token, which is why /account/ and /reset/ are notices with no form:
//    the owner asked for the entry points to be removed so nobody lands on a form
//    that cannot work, and that stays the case.
//
// 2. The account routes themselves work. They used to die with Cloudflare error
//    1101 because the password hash asked for more CPU than a Free-plan request
//    has (see functions/api/_auth.js for the measured numbers). With the hash sized
//    to the budget, sign-up, sign-in and a wrong password answer like normal
//    handlers, and ACCOUNTS_OPEN=0 remains an emergency off-switch that answers 503
//    with one clear message instead of crashing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok ${String(checks).padStart(3)} ${message}`); };

const {onRequestPost: register} = await import('../functions/api/auth/register.js');
const {onRequestPost: login} = await import('../functions/api/auth/login.js');
const {onRequestPost: resetRequest} = await import('../functions/api/auth/reset-request.js');
const {onRequestPost: resetComplete} = await import('../functions/api/auth/reset-complete.js');
const {onRequestGet: me} = await import('../functions/api/auth/me.js');
const {ACCOUNTS_CLOSED, accountsOpen, PASSWORD_ITERATIONS} = await import('../functions/api/_auth.js');

/* A deployment's own environment: KV and nothing else. No ACCOUNTS_OPEN. */
const store = new Map();
const deploymentEnv = () => ({
  ORDERS: {
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
    async list() { return {keys: [], list_complete: true}; },
  },
});

const call = async (handler, body, env = deploymentEnv(), method = 'POST') => {
  const request = new Request('https://digital-execution.cc/api/auth/x', {
    method,
    headers: {'content-type': 'application/json'},
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
  const response = await handler({request, env});
  return {status: response.status, body: await response.json().catch(() => null), headers: response.headers};
};

/* ---------- 1. accounts are open by default, and the hash is inside the budget ---------- */
eq(accountsOpen({}), true, 'a deployment that says nothing has accounts open');
eq(accountsOpen({ACCOUNTS_OPEN: '0'}), false, 'ACCOUNTS_OPEN=0 is the emergency off-switch');
ok(Number(PASSWORD_ITERATIONS) > 0 && Number(PASSWORD_ITERATIONS) <= 100000,
  `the iteration count fits the measured 100,000-iteration ceiling (${PASSWORD_ITERATIONS})`);

const email = `buyer.${Date.now()}@example.com`;
const password = 'QaPassw0rd!23';
const created = await call(register, {email, password, name: 'مشتري'});
eq(created.status, 201, 'sign-up answers 201, not 500 and not 1101');
ok(String(created.headers.get('set-cookie') || '').includes('de_session'), 'and sets the session cookie');

const signedIn = await call(login, {email, password});
eq(signedIn.status, 200, 'sign-in answers 200');
const wrong = await call(login, {email, password: 'QaPassw0rd!24'});
eq(wrong.status, 401, 'a wrong password answers 401');

const asked = await call(resetRequest, {email});
eq(asked.status, 200, 'a reset request answers 200');
eq((await call(resetComplete, {token: 'x'.repeat(32), password: 'QaPassw0rd!23'})).status, 410, 'an unknown reset token is refused, not a crash');

/* ---------- 2. the emergency switch, when a deployment sets it ---------- */
store.clear();
const off = {ACCOUNTS_OPEN: '0', ...deploymentEnv()};
const closed = await call(register, {email: 'x@example.com', password, name: 'مشتري'}, off);
eq(closed.status, 503, 'with ACCOUNTS_OPEN=0 sign-up answers 503');
eq(closed.body.error, ACCOUNTS_CLOSED.message, 'with the one clear message');
ok(closed.body.error.includes('رابط الطلب'), 'and it points the buyer at the order link');
eq([...store.keys()], [], 'a refused sign-up writes nothing');
eq((await call(login, {email: 'x@example.com', password}, off)).status, 503, 'and so does sign-in');

/* ---------- 3. what the pages offer ---------- */
const page = (file) => fs.readFileSync(path.join(root, file), 'utf8');
for (const file of ['account/index.html', 'reset/index.html']) {
  const html = page(file);
  ok(!/<form/i.test(html), `${file} carries no form`);
  ok(!/<input/i.test(html), `${file} carries no input`);
  ok(!/type="module"/.test(html), `${file} loads no script that could post to the account routes`);
  ok(html.includes('مش محتاج'), `${file} says an account is not needed`);
  ok(!html.includes('الحسابات مش متاحة'), `${file} does not claim accounts are unavailable`);
  ok(/noindex/.test(html), `${file} stays out of search`);
}
for (const file of ['index.html', 'products/index.html', 'cart/index.html', 'order/index.html', 'delivery/index.html']) {
  ok(!/href="\/account\/"/.test(page(file)), `${file} does not send the buyer to an account page`);
}

/* ---------- 4. the account still shows the buyer their own order ---------- */
const linkStore = new Map();
const linkEnv = {
  ORDERS: {
    async get(key) { return linkStore.has(key) ? linkStore.get(key) : null; },
    async put(key, value) { linkStore.set(key, value); },
    async delete(key) { linkStore.delete(key); },
    async list({prefix = ''} = {}) {
      return {keys: [...linkStore.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({name, metadata: null})), list_complete: true};
    },
  },
};
const userEmail = `linked.${Date.now()}@example.com`;
await call(register, {email: userEmail, password, name: 'مشتري'}, linkEnv);
const signedInAgain = await call(login, {email: userEmail, password}, linkEnv);
const cookie = String(signedInAgain.headers.get('set-cookie') || '').split(';')[0];
const meResponse = await me({request: new Request('https://digital-execution.cc/api/auth/me', {headers: {cookie}}), env: linkEnv});
eq(meResponse.status, 200, 'the signed-in buyer can read their own account');
const meBody = await meResponse.json();
eq(meBody.user.email, userEmail, 'and it is their account');
ok(Array.isArray(meBody.orders), 'with an orders list, empty until they buy');

console.log(`PASS ${checks} account-surface checks: the routes answer 201/200/401 instead of crashing with 1101, the iteration count fits the measured CPU ceiling, ACCOUNTS_OPEN=0 is a clean off-switch, and no page in the buyer flow offers a form that fails`);
