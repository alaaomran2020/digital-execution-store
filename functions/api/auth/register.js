import {json, fail} from '../_lib.js';
import {hashPassword, normaliseEmail, validEmail, passwordProblem, userKey, findUser, createSession, sessionCookie, publicUser, randomId, sameOrigin, requireJson, tooManyAttempts, noteAttempt} from '../_auth.js';

export async function onRequestPost({request, env}) {
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  if (!env.ORDERS) return fail('accounts are not configured', 503);
  const body = await request.json().catch(() => null);
  if (!body) return fail('invalid body', 400);
  const email = normaliseEmail(body.email);
  const password = String(body.password || '');
  const name = String(body.name || '').trim();
  if (!validEmail(email)) return fail('اكتب بريد إلكتروني صحيح', 400);
  const problem = passwordProblem(password);
  if (problem) return fail(problem, 400);
  if (name.length > 80) return fail('الاسم طويل أوي', 400);
  if (await tooManyAttempts(env, 'register', email, 5, 900)) return fail('محاولات كتير، جرّب بعد شوية', 429);
  if (await findUser(env, email)) return fail('البريد ده مسجل بالفعل. جرّب تسجيل الدخول', 409);
  await noteAttempt(env, 'register', email);
  const user = {
    id: randomId(12),
    email,
    name,
    password: await hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  await env.ORDERS.put(userKey(email), JSON.stringify(user));
  const sid = await createSession(env, email);
  return json({user: publicUser(user)}, 201, {'set-cookie': sessionCookie(sid)});
}
