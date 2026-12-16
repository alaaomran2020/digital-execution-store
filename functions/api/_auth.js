/* Accounts: one place that hashes a password, one place that reads a session.
 *
 * Choices, and why:
 *   - PBKDF2-SHA256 (210k iterations) through Web Crypto. It is the only
 *     password KDF the Workers runtime gives us without shipping a dependency,
 *     and it is the one Cloudflare's own docs recommend for this job. A plain
 *     hash is never stored, and a password never leaves this module.
 *   - Sessions are random ids kept in KV, delivered as an HttpOnly, Secure,
 *     SameSite=Lax cookie. Logout and a password reset delete the record, so a
 *     stolen cookie stops working; a signed stateless token could not do that.
 *   - Reset tokens are stored hashed and single-use, and the plain link is
 *     returned once to the seller, who sends it on WhatsApp. No email provider.
 */
import {json} from './_lib.js';

const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const unb64url = (text) => {
  const padded = text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (text.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};
export const randomId = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (text) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));

/* PBKDF2-SHA256, sized to what this deployment can actually finish.

   Measured, not estimated. functions/api/diag/hash.js (a temporary route, removed
   before this branch was delivered) ran one hash per request against the preview
   deployment and recorded the status: 100,000 iterations completed eight times out
   of eight; 101,000 failed with Cloudflare error 1101 three times out of three, and
   so did every count above it. So the Workers Free plan gives one request a CPU
   budget worth about 100,000 PBKDF2-SHA256 iterations, and the old 210,000 was
   double it: POST /api/auth/register could never finish, which is the 500 every
   sign-up hit.

   Two more measurements on the real sign-up route, not the bare one:
     - at 95,000 iterations the full register route still answers 201 ten times out of
       ten, so the rest of the request (user read, user write, session, linking the
       buyer's earlier orders) costs well under the 5,000-iteration gap to the ceiling;
     - at 50,000 the route answered 201 twenty times out of twenty and sign-in 200
       twenty times out of twenty, with no 1101.

   The hash gets half of the ceiling, not all of it, and the reason is growth: the
   account scan at sign-in reads one metadata row per order in the store, so its CPU
   cost rises with the store while the hash's stays fixed. 50,000 leaves about 47%
   headroom under the register route's own measured ceiling (95,000+) for that growth
   and for CPU jitter.

   What this costs in strength, said plainly: OWASP's current guidance for
   PBKDF2-SHA256 is 600,000 iterations, so this is twelve times cheaper than the
   recommendation. That is the honest limit of a free-plan request, and it is why the
   compensating controls below stay in place rather than being relaxed:

     - a password must be at least 8 characters with letters and digits
       (passwordProblem); raising the minimum to 12 is a one-line change if the owner
       wants it, and it is the cheapest way to buy back what the iteration count
       loses;
     - five sign-ups per address per fifteen minutes, eight sign-ins per address per
       fifteen minutes, both counted in KV (register.js, login.js);
     - an account only ever reveals the buyer's own orders. The order itself does not
       need an account at all: it is returned to from its reference plus its token,
       which is why the store keeps working with accounts switched off.

   Records carry the iteration count they were hashed with, so raising this number
   later does not invalidate an existing password: verifyPassword reads
   record.iterations. */
const ITERATIONS = 50000;
const KEY_LENGTH = 32;
/* Exported so the QA suite can hold the number to the measured CPU ceiling. */
export const PASSWORD_ITERATIONS = ITERATIONS;

/* Are the account routes open?

   Yes, by default: with the hash inside the CPU budget there is nothing left to
   close. The switch stays as an emergency off-switch for a deployment that cannot
   run the hash at all (ACCOUNTS_OPEN=0), and it is read on every request, so it can
   be flipped without touching code. */
export const accountsOpen = (env) => String(env?.ACCOUNTS_OPEN ?? '1') !== '0';
export const ACCOUNTS_CLOSED = {
  status: 503,
  message: 'الحسابات متوقفة مؤقتًا. مش محتاج حساب عشان ترجع لطلبك — افتح رابط الطلب اللي وصلك بعد تأكيد الدفع، أو كلّم المتجر على واتساب برقم الطلب.',
};

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256'}, key, KEY_LENGTH * 8);
  return {algo: 'pbkdf2-sha256', iterations: ITERATIONS, salt: b64url(salt), hash: b64url(new Uint8Array(bits))};
}

export async function verifyPassword(password, record) {
  if (!record || record.algo !== 'pbkdf2-sha256' || !record.salt || !record.hash) return false;
  const salt = unb64url(record.salt);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', salt, iterations: record.iterations || ITERATIONS, hash: 'SHA-256'}, key, KEY_LENGTH * 8));
  const expected = unb64url(record.hash);
  if (bits.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i += 1) diff |= bits[i] ^ expected[i];
  return diff === 0;
}

export const normaliseEmail = (value) => String(value || '').trim().toLowerCase();
export const validEmail = (email) => /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,20}$/.test(email);
export const passwordProblem = (password) => {
  const value = String(password || '');
  if (value.length < 8) return 'كلمة السر لازم ٨ حروف على الأقل';
  if (value.length > 200) return 'كلمة السر طويلة أوي';
  if (!/[A-Za-z\u0600-\u06FF]/.test(value) || !/[0-9]/.test(value)) return 'كلمة السر لازم فيها حروف وأرقام';
  return null;
};

/* ---------- storage keys ---------- */
export const userKey = (email) => `user:${email}`;
export const sessionKey = (sid) => `session:${sid}`;
export const resetKey = (hash) => `reset:${hash}`;
export const accountOrdersKey = (userId) => `acctorders:${userId}`;

export async function findUser(env, email) {
  const raw = await env.ORDERS.get(userKey(normaliseEmail(email)));
  return raw ? JSON.parse(raw) : null;
}

/* ---------- cookies ---------- */
export const SESSION_COOKIE = 'de_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export function sessionCookie(sid, {maxAge = SESSION_TTL_SECONDS} = {}) {
  return `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export function clearedSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
export const readCookie = (request, name) => {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return '';
};

export async function createSession(env, userId) {
  const sid = randomId(32);
  const now = Date.now();
  await env.ORDERS.put(sessionKey(sid), JSON.stringify({userId, createdAt: new Date(now).toISOString(), expiresAt: new Date(now + SESSION_TTL_SECONDS * 1000).toISOString()}));
  return sid;
}

export async function currentUser(env, request) {
  const sid = readCookie(request, SESSION_COOKIE);
  if (!sid) return null;
  const raw = await env.ORDERS.get(sessionKey(sid));
  if (!raw) return null;
  const session = JSON.parse(raw);
  if (Date.parse(session.expiresAt) < Date.now()) {
    await env.ORDERS.delete(sessionKey(sid));
    return null;
  }
  const user = await env.ORDERS.get(userKey(session.userId));
  return user ? {...JSON.parse(user), sid} : null;
}

export async function endSession(env, request) {
  const sid = readCookie(request, SESSION_COOKIE);
  if (sid) await env.ORDERS.delete(sessionKey(sid));
}

/* ---------- brute-force guard ---------- */
export async function tooManyAttempts(env, scope, key, limit = 8, windowSeconds = 900) {
  const bucket = `rl:${scope}:${key}`;
  const raw = await env.ORDERS.get(bucket);
  const now = Date.now();
  const record = raw ? JSON.parse(raw) : {count: 0, resetAt: now + windowSeconds * 1000};
  if (now > record.resetAt) return false;
  return record.count >= limit;
}
export async function noteAttempt(env, scope, key, windowSeconds = 900) {
  const bucket = `rl:${scope}:${key}`;
  const raw = await env.ORDERS.get(bucket);
  const now = Date.now();
  const record = raw ? JSON.parse(raw) : {count: 0, resetAt: now + windowSeconds * 1000};
  if (now > record.resetAt) { record.count = 0; record.resetAt = now + windowSeconds * 1000; }
  record.count += 1;
  await env.ORDERS.put(bucket, JSON.stringify(record), {expirationTtl: windowSeconds});
}

/* ---------- the shape a client may see ---------- */
export const publicUser = (user) => ({id: user.id, email: user.email, name: user.name || '', createdAt: user.createdAt});

export const sameOrigin = (request) => {
  const origin = request.headers.get('origin');
  if (!origin) return true; // same-origin fetch from the page always sends one; tools and tests may not
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
};

export const requireJson = (request) => (request.headers.get('content-type') || '').includes('application/json');
export const badRequest = (message) => json({error: message}, 400);
