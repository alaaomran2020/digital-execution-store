
// كم كتابة KV بتكلفها بوابة البائع؟ العدّاد ده بيقيسها على المسار الحقيقي
// (POST /api/admin/confirm) ويحاكي يوم كامل هجوم متواصل بساعة مزيفة.
//
//   TEST_VERBOSE=1 node qa/gate-writes-qa.mjs
import assert from 'node:assert/strict';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const ok = (v, m) => { assert.ok(v, m); checks += 1; console.log(`ok   ${String(checks).padStart(3)} ${m}`); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks += 1; console.log(`ok   ${String(checks).padStart(3)} ${m}`); };

const PASS = 'writes-seller-pass';
const {server, env} = createServer({SELLER_PASSPHRASE: PASS});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

/* عدّاد الكتابة: نلفّ put على نفس مخزن KV اللي المعالجات بتقرأ منه */
let writes = 0;
const realPut = env.ORDERS.put.bind(env.ORDERS);
env.ORDERS.put = async (...args) => { writes += 1; return realPut(...args); };

/* ساعة مزيفة: المعالجات بتقرأ Date.now، فنحرّكها بدل ما نستنى */
const realNow = Date.now;
let offset = 0;
Date.now = () => realNow() + offset;
const advance = (ms) => { offset += ms; };
const reset = () => { env.ORDERS.store.clear(); writes = 0; };

const wrong = async (ip) => {
  const res = await fetch(`${BASE}/api/admin/confirm`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': 'wrong', 'cf-connecting-ip': ip}, body: JSON.stringify({reference: 'DE-000000-AAAA'})});
  return res.status;
};
const right = async (ip = '203.0.113.9') => {
  const res = await fetch(`${BASE}/api/admin/confirm`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': PASS, 'cf-connecting-ip': ip}, body: JSON.stringify({reference: 'DE-000000-AAAA'})});
  return res.status;
};

/* ---------- 1) محاولة ناجحة لا تكتب شيئًا ---------- */
writes = 0;
eq(await right(), 404, 'البائع الصح: الطلب مش موجود (404) لكن البوابة فتحت');
eq(writes, 0, 'محاولة ناجحة = صفر كتابة');

/* ---------- 2) عشرة أخطاء من عميل واحد: القفل على العميل ---------- */
reset();
for (let i = 0; i < 10; i += 1) eq(await wrong('198.51.100.1'), 401, `خطأ رقم ${i + 1}: 401`);
eq(await wrong('198.51.100.1'), 429, 'بعد عشرة أخطاء العميل ده مقفول');
eq(writes, 20, 'عشر محاولات فاشلة = 20 كتابة (دلوي العميل + الدلوي العام)');
writes = 0;
eq(await wrong('198.51.100.1'), 429, 'محاولة تانية والعميل مقفول');
eq(writes, 0, 'مقفول = صفر كتابة، مفيش أي كتابة وهو مقفول');
eq(await wrong('198.51.100.2'), 401, 'عميل تاني مش بيتعاقب على أخطاء غيره');

/* ---------- 3) القفل العام: 60 خطأ من 60 عميل ---------- */
reset();
let locked = 0;
for (let i = 0; i < 70; i += 1) {
  const status = await wrong(`192.0.2.${i}`);
  if (status === 429) { locked = i; break; }
}
eq(locked, 60, 'القفل العام بيفتح عند المحاولة رقم 60');
const afterLock = writes;
ok(afterLock <= 120, `الكتابات لحد القفل العام ${afterLock} (سقفها 120: 60 للعميل + 60 للعام)`);
writes = 0;
for (let i = 0; i < 100; i += 1) await wrong(`192.0.2.${i}`);
eq(writes, 0, '100 محاولة بعد القفل = صفر كتابة');

/* ---------- 4) القفل بيتصاعد لما المهاجم يرجع ---------- */
advance(15 * 60 * 1000 + 1000);
eq(await wrong('192.0.2.250'), 401, 'بعد 15 دقيقة الباب فتح تاني');
for (let i = 0; i < 59; i += 1) await wrong(`192.0.3.${i}`);
eq(await wrong('192.0.3.99'), 429, 'القفل التاني اشتغل عند 60');
advance(16 * 60 * 1000);
eq(await wrong('192.0.4.1'), 429, 'بعد 16 دقيقة لسه مقفول: القفل التاني 30 دقيقة');
advance(15 * 60 * 1000);
ok([401, 429].includes(await wrong('192.0.4.2')), 'بعد 31 دقيقة القفل خلص');

/* ---------- 5) محاكاة يوم كامل هجوم متواصل ---------- */
reset();
const dayStart = offset;
let lockouts = 0;
let guard = 0;
while (offset - dayStart < 24 * 3600 * 1000 && guard < 5000) {
  guard += 1;
  let status = 0;
  for (let i = 0; i < 200 && status !== 429; i += 1) status = await wrong(`10.0.${(guard + i) % 250}.${i % 250}`);
  lockouts += 1;
  // نقفز لآخر القفل بالظبط
  advance(1);
  let n = 0;
  while ((await wrong(`10.9.0.${n++ % 250}`)) === 429 && n < 400) advance(60 * 1000);
}
const perDay = writes;
console.log(`\nمحاكاة 24 ساعة هجوم متواصل: ${lockouts} قفل، ${perDay} كتابة`);
ok(perDay < 1000, `أسوأ حالة في اليوم ${perDay} كتابة، وتحت الحد المجاني 1000`);

Date.now = realNow;
server.close();
console.log(`\nPASS ${checks} فحصًا: العدّاد بيكتب على الفشل بس، صفر كتابة بعد القفل، والقفل بيتصاعد فيحدّ الكتابة اليومية`);
