import {json, fail} from '../_lib.js';
import {normaliseEmail, validEmail, findUser, randomId, sha256, resetKey, sameOrigin, requireJson, tooManyAttempts, noteAttempt, accountsOpen, ACCOUNTS_CLOSED} from '../_auth.js';

const TTL_MINUTES = 30;

/* The buyer asks for a way back in. No email provider is involved: the request
 * only creates a single-use token, and the seller is the one who hands the link
 * over (the same way every order already ends). The response is the same whether
 * or not the address exists, so this endpoint cannot be used to discover accounts. */
export async function onRequestPost({request, env}) {
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  if (!env.ORDERS) return fail('accounts are not configured', 503);
  if (!accountsOpen(env)) return fail(ACCOUNTS_CLOSED.message, ACCOUNTS_CLOSED.status);
  const body = await request.json().catch(() => null);
  const email = normaliseEmail(body?.email);
  if (!validEmail(email)) return fail('اكتب بريد إلكتروني صحيح', 400);
  if (await tooManyAttempts(env, 'reset', email, 3, 3600)) return fail('طلبت استرجاع كتير. جرّب بعد ساعة', 429);
  await noteAttempt(env, 'reset', email, 3600);
  const user = await findUser(env, email);
  if (!user) return json({ok: true, message: 'لو البريد ده مسجل، هيوصلك رابط الاسترجاع من المتجر.'}, 200);
  const token = randomId(24);
  const expiresAt = new Date(Date.now() + TTL_MINUTES * 60000).toISOString();
  await env.ORDERS.put(resetKey(await sha256(token)), JSON.stringify({email, createdAt: new Date().toISOString(), expiresAt, used: false}), {expirationTtl: TTL_MINUTES * 60});
  await env.ORDERS.put(`resetreq:${email}`, JSON.stringify({email, token, expiresAt, requestedAt: new Date().toISOString()}), {expirationTtl: TTL_MINUTES * 60});
  return json({ok: true, message: 'لو البريد ده مسجل، هيوصلك رابط الاسترجاع من المتجر.'}, 200);
}
