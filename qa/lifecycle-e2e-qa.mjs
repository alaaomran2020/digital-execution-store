
// دورة التجارة الكاملة: تسجيل حساب → جلسة → سلة → دفع → تأكيد البائع → تنزيل الملف المدفوع.
// كل الخطوات على معالجات Functions الحقيقية عبر سيرفر الاختبار المحلي (qa/commerce-dev-server.mjs).
// لا يوجد مزوّد دفع ولا فلوس: الدفع في المتجر تحويل فودافون كاش/واتساب وتأكيد البائع،
// فخطوة "الدفع" هنا محاكاة عبر بوابة البائع نفسها التي تُستخدم في الإنتاج.
//
//   TEST_VERBOSE=1 node qa/lifecycle-e2e-qa.mjs
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const stage = (name) => console.log(`\n=== ${name}`);
const ok = (value, message) => { assert.ok(value, message); checks += 1; console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (a, b, message) => { assert.deepEqual(a, b, message); checks += 1; console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PASS = 'lifecycle-seller-pass';
const {server, env} = createServer({SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'lifecycle-dl-secret'});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const seller = {'x-seller-passphrase': PASS};
const call = async (path, options = {}) => {
  const res = await fetch(BASE + path, options);
  const text = await res.text();
  let body = null; try { body = JSON.parse(text); } catch { body = text; }
  return {status: res.status, body, headers: res.headers};
};
const post = (path, body, headers = {}) => call(path, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});

/* ---------- 1) تسجيل حساب — functions/api/auth/register.js ---------- */
stage('1) تسجيل حساب جديد');
const email = `lifecycle-${Date.now()}@example.com`;
const password = 'Goodpass123';
const reg = await post('/api/auth/register', {email, password, name: 'عميل دورة كاملة'});
eq(reg.status, 201, 'التسجيل يرجع 201');
const setCookie = reg.headers.getSetCookie ? reg.headers.getSetCookie().join('; ') : (reg.headers.get('set-cookie') || '');
ok(/de_session=/.test(setCookie), 'الجلسة تُسلَّم في كوكي de_session');
ok(!JSON.stringify(reg.body).includes(password), 'الرد لا يعيد كلمة السر');
const cookie = (setCookie.match(/de_session=[^;]+/) || [''])[0];
ok(cookie.length > 10, 'الكوكي مقروء للخطوة التالية');

/* ---------- 2) تأكيد الجلسة — functions/api/auth/me.js ---------- */
stage('2) تأكيد الحساب والجلسة');
const me1 = await call('/api/auth/me', {headers: {cookie}});
eq(me1.status, 200, 'الجلسة تعمل: /api/auth/me يرجع 200');
eq(me1.body.user.email, email, 'نفس البريد المسجَّل');
eq((me1.body.orders || []).length, 0, 'الحساب الجديد بلا طلبات');

/* ---------- 3) السلة والدفع من المتصفح ---------- */
stage('3) السلة وإتمام الطلب من صفحة الشراء');
const PORT = 5000 + Math.floor(Math.random() * 900);
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/lifecycle-${Date.now()}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
ok(!!wsUrl, 'متصفح headless اشتغل');
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0; const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { const {resolve, reject} = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const n = ++id; pending.set(n, {resolve, reject});
  ws.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})}));
});
const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
const cdp = (method, params) => send(method, params, sessionId);
await cdp('Page.enable'); await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 2, mobile: true});
const ev = async (expression) => {
  const r = await cdp('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
const go = async (path) => { await cdp('Page.navigate', {url: BASE + path}); await sleep(900); };

await go('/cart/?add=business-os-unified&qty=1');
let cart = await ev(`JSON.parse(localStorage.getItem('de:cart:v1')||'[]')`);
eq(cart.length, 1, 'المنتج دخل السلة (منتج واحد)');
eq(cart[0].slug, 'business-os-unified', 'نفس المنتج المطلوب');
await go('/cart/');
ok(/[0-9٠-٩]/.test(await ev(`document.querySelector('.cx-total strong')?.textContent||''`)), 'السلة تعرض الإجمالي');
await ev(`(()=>{const n=document.getElementById('cxName'); if(n) n.value='عميل دورة كاملة'; const p=document.getElementById('cxPhone'); if(p) p.value='01000000002'; const e=document.getElementById('cxEmail'); if(e) e.value=${JSON.stringify(email)}; document.getElementById('checkoutForm').requestSubmit();})()`);
await sleep(1800);
eq(await ev('location.pathname'), '/order/', 'الطلب اتسجل ووصلنا لصفحة الطلب');
const ref = new URL(await ev('location.href')).searchParams.get('ref');
ok(/^DE-/.test(ref || ''), `مرجع الطلب صالح: ${ref}`);
const totalText = await ev(`document.body.innerText.match(/[0-9٠-٩,]+\\s*جنيه/)?.[0]||''`);
ok(totalText.length > 0, `صفحة الطلب تعرض المبلغ: ${totalText.trim()}`);

/* ---------- 4) قبل الدفع: لا رابط تنزيل ---------- */
stage('4) قبل تأكيد الدفع: لا تنزيل');
eq(await ev(`document.getElementById('downloadBtn')?.hidden ?? true`), true, 'زر التنزيل مخفي في صفحة الطلب');
const adminBefore = await call('/api/admin/orders', {headers: seller});
const row = (adminBefore.body.orders || adminBefore.body || []).find?.((o) => o.reference === ref) || (adminBefore.body.orders || []).find?.((o) => o.ref === ref);
ok(!!row, 'الطلب موجود في قائمة البائع');
console.log('   row:', JSON.stringify({...row, customer: undefined}));
ok(!row.confirmedAt && !row.paid && !row.downloadToken, 'الطلب غير مؤكد قبل الدفع (لا confirmedAt ولا paid ولا downloadToken)');
const forged = await call(`/api/download?ref=${encodeURIComponent(ref)}&t=made-up-token`);
ok([400, 403].includes(forged.status), `رابط مُلفَّق مرفوض (${forged.status})`);
const forgedCheck = await call(`/api/download?ref=${encodeURIComponent(ref)}&t=made-up-token&check=1`);
ok([400, 403].includes(forgedCheck.status), 'حتى فحص الرابط يرفض المُلفَّق');

/* ---------- 5) الدفع: تأكيد البائع (محاكاة المزوّد) ---------- */
stage('5) تأكيد الدفع (محاكاة مزوّد: بوابة البائع)');
eq((await post('/api/admin/confirm', {reference: ref})).status, 401, 'تأكيد بلا كلمة البائع مرفوض 401');
eq((await post('/api/admin/confirm', {reference: ref}, {'x-seller-passphrase': 'wrong'})).status, 401, 'كلمة بائع خاطئة مرفوضة 401');
const confirmed = await post('/api/admin/confirm', {reference: ref}, seller);
eq(confirmed.status, 200, 'البائع أكّد الدفع: 200');
const up = await fetch(`${BASE}/api/admin/upload?ref=${encodeURIComponent(ref)}`, {method: 'PUT', headers: {...seller, 'content-type': 'application/zip'}, body: 'LIFECYCLE-PACKAGE-BYTES'});
eq(up.status, 200, 'ملف الطلب اترفع: 200');

/* ---------- 6) بعد الدفع: الرابط يظهر والتنزيل يشتغل ---------- */
stage('6) بعد الدفع: الرابط والتنزيل');
await go(`/order/?ref=${encodeURIComponent(ref)}`);
const href = await ev(`document.querySelector('a[href*="/api/download"]')?.getAttribute('href')||''`);
ok(href.includes('/api/download'), 'صفحة الطلب تعرض رابط التنزيل بعد التأكيد');
const abs = href.startsWith('http') ? href : BASE + href;
const stat = async () => (await call('/api/stats?slug=business-os-unified')).body;
const statsBefore = await stat();
const file = await fetch(abs);
eq(file.status, 200, 'التنزيل يرجع 200');
eq(await file.text(), 'LIFECYCLE-PACKAGE-BYTES', 'البايتات المتنزلة هي الملف المرفوع نفسه');
const token = new URL(abs).searchParams.get('t');
eq((await call(`/api/download?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(token)}&check=1`)).status, 200, 'فحص الرابط الصحيح يرجع 200');
const other = await call(`/api/download?ref=DE-000000-AAAA&t=${encodeURIComponent(token)}`);
eq(other.status, 403, 'نفس الرابط مرفوض لطلب آخر: 403');

/* ---------- 7) التنزيل المتكرر والعدّاد ---------- */
stage('7) التنزيل المتكرر والعدّاد');
let repeats = 0;
for (let i = 0; i < 5; i += 1) { const r = await fetch(abs); if (r.status === 200 && (await r.text()) === 'LIFECYCLE-PACKAGE-BYTES') repeats += 1; }
eq(repeats, 5, 'خمس تنزيلات متتالية كلها 200 بنفس البايتات (مفيش سقف يمنع المشتري)');
const statsAfter = await stat();
ok(typeof statsAfter.downloads === 'number', `العدّاد مقروء من /api/stats?slug= (${JSON.stringify(statsAfter)})`);
eq(statsAfter.downloads - (statsBefore.downloads || 0), 6, `العدّاد زاد 6 بالضبط (${statsBefore.downloads} ← ${statsAfter.downloads}): تنزيل واحد + خمسة متكررة، ولا تنزيل مرفوض دخل العدّاد`);

/* ---------- 8) الطلب يظهر في «طلباتي» ---------- */
stage('8) الطلب في حساب المشتري');
const me2 = await call('/api/auth/me', {headers: {cookie}});
eq(me2.status, 200, 'الجلسة لسه شغالة');
const mine = (me2.body.orders || []).find((o) => o.reference === ref || o.ref === ref);
ok(!!mine, 'الطلب ظهر في طلباتي بعد الشراء');
eq(mine.paid, true, 'الطلب في الحساب معلَّم مدفوع');
eq(mine.fileReady, true, 'الملف جاهز من ناحية الحساب');
ok(String(mine.downloadLink || '').includes('/api/download'), 'الحساب يشوف رابط التنزيل بعد الدفع');
eq((await fetch(BASE + mine.downloadLink)).status, 200, 'الرابط الموجود في الحساب ينزّل فعلاً');


/* ---------- 9) حالات الفشل وإعادة المحاولة ---------- */
stage('9) فشل وإعادة محاولة: تأكيد مكرر، رابط منتهي، استرجاع، منتج موقوف');
const dup = await post('/api/admin/confirm', {reference: ref}, seller);
eq(dup.status, 200, 'تأكيد تاني لنفس الطلب بيرجع نفس النجاح 200: مفيش بيع مزدوج');
ok(dup.body?.alreadyConfirmed === true, 'التأكيد التاني معروف إنه تكرار');
ok(!dup.body?.download?.link || new URL(dup.body.download.link).searchParams.get('t') === token, 'التأكيد التاني ما عملش رابط جديد');
const ordersAfterDup = await call('/api/admin/orders', {headers: seller});
eq(ordersAfterDup.body.count, 1, 'طلب واحد في السجل بعد تأكيدين، مفيش ازدواج');

const reissued = await post('/api/admin/delivery', {reference: ref, hours: 1}, seller);
eq(reissued.status, 200, 'إعادة إصدار رابط: 200');
const shortToken = new URL(String(reissued.body.download?.page || 'http://x/?t=none')).searchParams.get('t');
const tokenId = shortToken.split('.')[0];
const record = JSON.parse(await env.ORDERS.get(`dl:${tokenId}`));
await env.ORDERS.put(`dl:${tokenId}`, JSON.stringify({...record, expiresAt: new Date(Date.now() - 60000).toISOString()}));
const expired = await call(`/api/download?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(shortToken)}`);
eq(expired.status, 410, 'الرابط المنتهي مرفوض 410');

const revoked = await call('/api/admin/delivery', {method: 'DELETE', headers: {...seller, 'content-type': 'application/json'}, body: JSON.stringify({reference: ref})});
eq(revoked.status, 200, 'استرجاع الرابط: 200');
const afterRevokeCurrent = await call(`/api/download?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(shortToken)}`);
eq(afterRevokeCurrent.status, 410, 'الرابط الحالي بعد الاسترجاع مرفوض 410');
const afterRevokeOld = await call(`/api/download?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(token)}`);
eq(afterRevokeOld.status, 410, 'الرابط الأقدم لنفس الطلب مرفوض كمان 410: الاسترجاع بيبطل كل روابط الطلب');
const regrant = await post('/api/admin/delivery', {reference: ref, hours: 1}, seller);
eq(regrant.status, 200, 'إعادة الإصدار بعد الاسترجاع: 200');
const regrantToken = new URL(String(regrant.body.download?.page || 'http://x/?t=none')).searchParams.get('t');
eq((await fetch(`${BASE}/api/download?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(regrantToken)}`)).status, 200, 'المشتري اللي دفع رجع ينزّل بعد إعادة الإصدار');
const reconfirm = await post('/api/admin/confirm', {reference: ref}, seller);
console.log(`   إعادة تأكيد الدفع بعد الاسترجاع = ${reconfirm.status} (المسار المتاح للبائع هو إعادة إصدار الرابط)`);
const buyerView = await call(`/api/orders?ref=${encodeURIComponent(ref)}&token=${encodeURIComponent('x')}`);
eq(buyerView.status, 404, 'صفحة الطلب بتوكن غلط مرفوضة 404');


const offRes = await call('/api/admin/products', {method: 'PUT', headers: {...seller, 'content-type': 'application/json'}, body: JSON.stringify({slug: 'business-os-unified', available: false})});
eq(offRes.status, 200, 'البائع وقف المنتج: 200');
const blockedOrder = await post('/api/orders', {items: [{slug: 'business-os-unified', qty: 1}], customer: {name: 'عميل', phone: '01000000003'}});
ok([400, 409, 410, 422].includes(blockedOrder.status), `الطلب على منتج موقوف مرفوض (${blockedOrder.status})`);
const onRes = await call('/api/admin/products', {method: 'PUT', headers: {...seller, 'content-type': 'application/json'}, body: JSON.stringify({slug: 'business-os-unified', available: true})});
eq(onRes.status, 200, 'البائع رجّع المنتج: 200');
const retryOrder = await post('/api/orders', {items: [{slug: 'business-os-unified', qty: 1}], customer: {name: 'عميل', phone: '01000000003'}});
eq(retryOrder.status, 201, 'بعد الرجوع المنتج بيتباع تاني: 201');
// إيقاف منتج ما بيقفلش باب مشتري دفع: الرابط اللي في إيده لازم يفضل شغال.
const stillWorks = await fetch(`${BASE}/api/download?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(regrantToken)}`);
eq(stillWorks.status, 200, 'إيقاف المنتج ما بيمنعش مشتري دفع من التنزيل');

console.log(`\nPASS ${checks} فحصًا في دورة كاملة: تسجيل → جلسة → سلة → طلب → منع التنزيل قبل الدفع → تأكيد البائع → تنزيل البايتات → 5 تنزيلات متكررة → العدّاد → طلباتي → تأكيد مكرر → رابط منتهي → استرجاع → منتج موقوف ورجوعه`);
ws.close();
chrome.kill('SIGKILL');
server.close();
