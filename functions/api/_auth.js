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

const ITERATIONS = 210000;
const KEY_LENGTH = 32;

/* Are the account routes open on this deployment?

   No, and the reason is measurable: the password hash below is PBKDF2-SHA256 at
   210,000 iterations — the cost Cloudflare's own guidance recommends for a
   password — and that is more CPU than the Workers Free plan gives one request
   (10 ms). On the live deployment POST /api/auth/register answers HTTP 500 with
   Cloudflare error 1101: the runtime stops the Worker instead of letting the code
   return an error. So sign-up has never worked in production, and a buyer who
   followed the link to it landed on a form that could not work.

   Two honest fixes existed and the owner chose the one that costs nothing and
   weakens nothing: the buyer journey does not need an account at all (an order is
   returned to from its reference plus its token), so the account routes answer
   with a clear message and the hashing cost stays exactly as it is. Nothing is
   deleted: the code, the endpoints and any stored account records stay in place.

   The switch is opt-in and off everywhere by default: accountsOpen(env) is true
   only when the deployment sets ACCOUNTS_OPEN=1, which is the honest way to say
   "this deployment can run 210,000 PBKDF2 iterations inside one request". The
   local test harness sets it so the account code keeps its coverage. */
export const accountsOpen = (env) => String(env?.ACCOUNTS_OPEN || '') === '1';
export const ACCOUNTS_CLOSED = {
  status: 503,
  message: 'الحسابات مش متاحة دلوقتي. مش محتاج حساب عشان ترجع لطلبك — افتح رابط الطلب اللي وصلك بعد تأكيد الدفع، أو كلّم المتجر على واتساب برقم الطلب.',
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
