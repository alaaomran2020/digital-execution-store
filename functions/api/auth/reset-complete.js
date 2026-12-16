import {json, fail} from '../_lib.js';
import {sha256, resetKey, passwordProblem, hashPassword, userKey, sameOrigin, requireJson, sessionKey, accountsOpen, ACCOUNTS_CLOSED} from '../_auth.js';

/* One-time link: it works once, it expires, and completing it kills every open
 * session of that account, because whoever reset the password may be locking
 * someone else out. */
export async function onRequestPost({request, env}) {
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  if (!env.ORDERS) return fail('accounts are not configured', 503);
  if (!accountsOpen(env)) return fail(ACCOUNTS_CLOSED.message, ACCOUNTS_CLOSED.status);
  const body = await request.json().catch(() => null);
  const token = String(body?.token || '');
  const password = String(body?.password || '');
  if (!token) return fail('الرابط ناقص', 400);
  const problem = passwordProblem(password);
  if (problem) return fail(problem, 400);
  const key = resetKey(await sha256(token));
  const raw = await env.ORDERS.get(key);
  if (!raw) return fail('الرابط غير صالح أو انتهت مدته', 410);
  const record = JSON.parse(raw);
  if (record.used) return fail('الرابط مستخدم قبل كده', 410);
  if (Date.parse(record.expiresAt) < Date.now()) return fail('الرابط انتهت مدته', 410);
  const rawUser = await env.ORDERS.get(userKey(record.email));
  if (!rawUser) return fail('الحساب مش موجود', 404);
  const user = JSON.parse(rawUser);
  try { user.password = await hashPassword(password); }
  catch { return fail(ACCOUNTS_CLOSED.message, ACCOUNTS_CLOSED.status); }
  user.passwordChangedAt = new Date().toISOString();
  await env.ORDERS.put(userKey(record.email), JSON.stringify(user));
  await env.ORDERS.put(key, JSON.stringify({...record, used: true, usedAt: new Date().toISOString()}), {expirationTtl: 60});
  await env.ORDERS.delete(`resetreq:${record.email}`);
  // every session of this account is over
  const sessions = await env.ORDERS.list({prefix: 'session:'});
  for (const {name} of sessions.keys) {
    const session = JSON.parse((await env.ORDERS.get(name)) || 'null');
    if (session?.userId === record.email) await env.ORDERS.delete(name);
  }
  return json({ok: true, email: record.email}, 200);
}
