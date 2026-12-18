// The account page in a real browser: register, place an order, see it in
// «طلباتي», download it, log out, and come back with the password.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PORT = 5100 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'browser-accounts-pass';
const {server} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'browser-accounts-secret'});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=/tmp/acc-${Date.now()}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params?.exceptionDetails?.exception?.description || 'exception');
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(String(msg.params.args?.[0]?.value ?? ''));
  if (msg.id && pending.has(msg.id)) { const {resolve, reject} = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, {resolve, reject}); ws.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})})); });
const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
const call = (m, p) => send(m, p, sessionId);
await call('Page.enable');
await call('Runtime.enable');
await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 900, deviceScaleFactor: 2, mobile: true});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
const go = async (path) => { await call('Page.navigate', {url: BASE + path}); await sleep(900); };
const text = () => ev('document.body.innerText');

const email = `browser${Date.now()}@example.com`;
const password = 'Goodpass123';

/* ---------- the account surface is closed on this deployment ----------
   The password hash is PBKDF2 at 210,000 iterations, more CPU than the Free plan
   gives one request, so the owner closed accounts rather than weaken it and the
   buyer journey returns to an order through its link. The page must therefore say
   so and offer nothing to fill in. When accounts are opened again (a deployment
   that sets ACCOUNTS_OPEN=1 and can afford the hash), this block is skipped and
   the full journey below runs unchanged. */
await go('/account/');
const closedText = await text();
if (closedText.includes('مش محتاج حساب')) {
  ok(!(await ev(`Boolean(document.querySelector('form'))`)), 'the closed account page offers no form');
  ok(!(await ev(`Boolean(document.querySelector('input'))`)), 'and nothing to type into');
  ok(closedText.includes('رابط الطلب'), 'it points the buyer at the order link');
  ok(closedText.includes('واتساب'), 'and at the WhatsApp line');
  const closedOverflow = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  ok(closedOverflow <= 1, `the closed page has no horizontal overflow at 390px (${closedOverflow}px)`);
  eq(consoleErrors.length, 0, 'no console errors on the closed page: ' + consoleErrors.slice(0, 2).join(' | '));
  console.log(`PASS ${checks} account browser checks: the account surface is not offered, the page says an account is not needed, offers no form and nothing to type into, points at the order link and the WhatsApp line, and holds up at 390px`);
  ws.close();
  chrome.kill('SIGKILL');
  server.close();
  process.exit(0);
}

/* ---------- register through the page ---------- */
await go('/account/');
ok((await text()).includes('تسجيل الدخول'), 'the account page offers a login form');
ok((await text()).includes('حساب جديد'), 'and a sign-up form');
await ev(`document.getElementById('regEmail').value='${email}';document.getElementById('regPassword').value='${password}';document.getElementById('regName').value='عميل متصفح';document.getElementById('registerForm').requestSubmit()`);
await sleep(1500);
ok((await text()).includes('طلباتي'), 'after sign-up the page shows my orders');
eq(await ev(`document.getElementById('whoEmail').textContent`), email, 'the signed-in email is shown');
ok((await text()).includes('مفيش طلبات'), 'a fresh account says it has no orders yet');

/* ---------- a weak password is refused in the page ---------- */
await ev(`document.getElementById('logoutBtn').click()`); await sleep(800);
await ev(`document.getElementById('regEmail').value='other${Date.now()}@example.com';document.getElementById('regPassword').value='short';document.getElementById('registerForm').requestSubmit()`);
await sleep(700);
ok((await text()).includes('٨ حروف'), 'a short password is refused with the reason');

/* ---------- an order, then it appears in طلباتي ---------- */
await ev(`document.getElementById('loginEmail').value='${email}';document.getElementById('loginPassword').value='${password}';document.getElementById('loginForm').requestSubmit()`);
await sleep(1200);
const created = await ev(`(async()=>{const r=await fetch('/api/orders',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({items:[{slug:'restock-desk',qty:1}],customer:{name:'عميل متصفح',phone:'01000000009',email:'${email}'}})});return (await r.json()).reference})()`);
ok(/^DE-/.test(created || ''), 'an order is created for the signed-in buyer');
await go('/account/');
ok((await text()).includes(created), 'the order shows up in طلباتي');
ok((await text()).includes('بانتظار تأكيد الدفع'), 'and it is honestly shown as unpaid');
eq(await ev(`document.querySelectorAll('#ordersBody a[href*="/api/download"]').length`), 0, 'an unpaid order offers no download');

/* ---------- seller confirms, the file appears ---------- */
await fetch(`${BASE}/api/admin/confirm`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': PASS}, body: JSON.stringify({reference: created})});
await fetch(`${BASE}/api/admin/upload?ref=${encodeURIComponent(created)}`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: 'ACCOUNT-BROWSER-FILE'});
await go('/account/');
const link = await ev(`document.querySelector('#ordersBody a[href*="/api/download"]')?.getAttribute('href')||''`);
ok(link.includes('/api/download'), 'after confirmation the account offers the download');
const file = await fetch(BASE + link);
eq(file.status, 200, 'the account download works');
eq(await file.text(), 'ACCOUNT-BROWSER-FILE', 'and it is the right file');

/* ---------- logout, then the reset link ---------- */
await ev(`document.getElementById('logoutBtn').click()`); await sleep(900);
ok((await text()).includes('تسجيل الدخول'), 'logout returns to the signed-out view');
await go('/account/');
ok((await text()).includes('تسجيل الدخول'), 'the session does not come back after a reload');

const reset = await fetch(`${BASE}/api/admin/resets`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': PASS}, body: JSON.stringify({email})}).then((r) => r.json());
await go(reset.link);
ok((await text()).includes('كلمة السر الجديدة'), 'the reset link opens the reset form');
await ev(`document.getElementById('pass').value='Newpass456';document.getElementById('pass2').value='Newpass456';document.getElementById('form').requestSubmit()`);
await sleep(1200);
ok((await text()).includes('تم تغيير كلمة السر'), 'the new password is accepted');
await go('/account/');
await ev(`document.getElementById('loginEmail').value='${email}';document.getElementById('loginPassword').value='Newpass456';document.getElementById('loginForm').requestSubmit()`);
await sleep(1300);
ok((await text()).includes('طلباتي'), 'the new password signs in');
ok((await text()).includes(created), 'and the old order is still there');

/* ---------- layout ---------- */
for (const path of ['/account/', reset.link]) {
  await go(path);
  const overflow = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  ok(overflow <= 1, `${path} has no horizontal overflow at 390px (${overflow}px)`);
}
eq(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.slice(0, 2).join(' | '));

console.log(`PASS ${checks} account browser checks: sign-up, weak password refused, order in طلباتي before and after payment, account download, logout, one-time reset link, sign in with the new password, 390px layout, no console errors`);
ws.close();
chrome.kill('SIGKILL');
server.close();
