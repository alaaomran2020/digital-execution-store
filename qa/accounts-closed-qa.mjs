// The account routes are closed on this deployment, and they say so.
//
// Why: the password hash is PBKDF2-SHA256 at 210,000 iterations, which is more CPU
// than the Workers Free plan gives one request, so POST /api/auth/register used to
// end in HTTP 500 with Cloudflare error 1101 — the runtime stopping the Worker
// instead of the code returning an error. The buyer journey does not need an
// account (an order is returned to from its reference plus its token), so the owner
// closed the account surface rather than weaken the hash or pay for a plan.
//
// What this holds to account:
//   1. with no ACCOUNTS_OPEN in the environment, the four account routes answer 503
//      with one clear message, and they do not throw;
//   2. the message tells the buyer what to do instead;
//   3. /account/ and /reset/ carry no form and no script that could post to them;
//   4. no page in the buyer flow links to a form that fails.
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
const {ACCOUNTS_CLOSED, accountsOpen} = await import('../functions/api/_auth.js');

/* A deployment's own environment: KV and the two secrets, and no ACCOUNTS_OPEN. */
const store = new Map();
const deploymentEnv = {
  ORDERS: {
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
    async list() { return {keys: [], list_complete: true}; },
  },
};

eq(accountsOpen({}), false, 'accounts are closed when the deployment does not open them');
eq(accountsOpen({ACCOUNTS_OPEN: '1'}), true, 'and open only when it says so explicitly');

const call = async (handler, body, env = deploymentEnv) => {
  const request = new Request('https://digital-execution.cc/api/auth/x', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(body),
  });
  const response = await handler({request, env});
  return {status: response.status, body: await response.json()};
};

/* A real sign-up attempt: a valid email and a password that passes the rules, so
   nothing but the closed door can explain the answer. */
const attempt = await call(register, {email: 'buyer@example.com', password: 'QaPassw0rd!23', name: 'مشتري'});
eq(attempt.status, 503, 'register answers 503 instead of crashing with error 1101');
eq(attempt.body.error, ACCOUNTS_CLOSED.message, 'register says exactly the one clear message');
ok(attempt.body.error.includes('رابط الطلب'), 'the message tells the buyer to use the order link');
ok(!attempt.body.error.toLowerCase().includes('error'), 'the message is not a stack trace');

const signIn = await call(login, {email: 'buyer@example.com', password: 'QaPassw0tb!23'});
eq(signIn.status, 503, 'login answers 503, not a crash');
eq(signIn.body.error, ACCOUNTS_CLOSED.message, 'login gives the same message');

const ask = await call(resetRequest, {email: 'buyer@example.com'});
eq(ask.status, 503, 'a password-reset request answers 503, not a crash');

const complete = await call(resetComplete, {token: 'x'.repeat(32), password: 'QaPassw0rd!23'});
eq(complete.status, 503, 'completing a password reset answers 503, not a crash');

/* No account was created and nothing was written by a refused call. */
eq([...store.keys()], [], 'a refused sign-up writes nothing to the store');

/* ---------- the pages a buyer can reach ---------- */
const page = (file) => fs.readFileSync(path.join(root, file), 'utf8');
for (const file of ['account/index.html', 'reset/index.html']) {
  const html = page(file);
  ok(!/<form/i.test(html), `${file} carries no form`);
  ok(!/<input/i.test(html), `${file} carries no input`);
  ok(!/type="module"/.test(html), `${file} loads no script that could post to the closed routes`);
  ok(html.includes('/order/') || html.includes('رابط الطلب'), `${file} points at the order link instead`);
  ok(/noindex/.test(html), `${file} stays out of search`);
}

/* Every page in the buyer flow: none of them may send the buyer to a form that fails. */
const flow = ['index.html', 'products/index.html', 'cart/index.html', 'order/index.html', 'delivery/index.html', 'account/index.html', 'reset/index.html'];
for (const file of flow) {
  const html = page(file);
  ok(!/action="\/api\/auth\/(register|login)"/.test(html), `${file} does not post to the account routes`);
}
for (const file of ['index.html', 'products/index.html', 'cart/index.html', 'order/index.html', 'delivery/index.html']) {
  ok(!/href="\/account\/"/.test(page(file)), `${file} does not link to the account page`);
}

console.log(`PASS ${checks} closed-account checks: the four account routes answer 503 with one clear message instead of crashing, nothing is written, and no page in the buyer flow offers a form that cannot work`);
