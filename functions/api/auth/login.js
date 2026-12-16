import {json, fail} from '../_lib.js';
import {verifyPassword, normaliseEmail, validEmail, findUser, createSession, sessionCookie, publicUser, sameOrigin, requireJson, tooManyAttempts, noteAttempt, userKey, accountsOpen, ACCOUNTS_CLOSED} from '../_auth.js';
import {linkOrdersToAccount} from './_link.js';

export async function onRequestPost({request, env}) {
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  if (!env.ORDERS) return fail('accounts are not configured', 503);
  if (!accountsOpen(env)) return fail(ACCOUNTS_CLOSED.message, ACCOUNTS_CLOSED.status);
  const body = await request.json().catch(() => null);
  if (!body) return fail('invalid body', 400);
  const email = normaliseEmail(body.email);
  const password = String(body.password || '');
  if (!validEmail(email) || !password) return fail('بيانات الدخول ناقصة', 400);
  if (await tooManyAttempts(env, 'login', email, 8, 900)) return fail('محاولات دخول كتير. جرّب بعد ربع ساعة', 429);
  const user = await findUser(env, email);
  // Same answer for "no such account" and "wrong password": never confirm which.
  const stored = user ? JSON.parse(await env.ORDERS.get(userKey(email))) : null;
  let ok = false;
  if (stored) {
    try { ok = await verifyPassword(password, stored.password); }
    catch { return fail(ACCOUNTS_CLOSED.message, ACCOUNTS_CLOSED.status); }
  }
  if (!ok) {
    await noteAttempt(env, 'login', email);
    return fail('البريد أو كلمة السر غلط', 401);
  }
  await linkOrdersToAccount(env, stored);
  const sid = await createSession(env, email);
  return json({user: publicUser(stored)}, 200, {'set-cookie': sessionCookie(sid)});
}
