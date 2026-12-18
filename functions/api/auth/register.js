import {json, fail} from '../_lib.js';
import {hashPassword, normaliseEmail, validEmail, passwordProblem, userKey, findUser, createSession, sessionCookie, publicUser, randomId, sameOrigin, requireJson, tooManyAttempts, noteAttempt, accountsOpen, ACCOUNTS_CLOSED} from '../_auth.js';
import {linkOrdersToAccount} from './_link.js';

export async function onRequestPost({request, env}) {
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  if (!env.ORDERS) return fail('accounts are not configured', 503);
  /* Closed on this deployment: the hash cannot run inside the Free plan's CPU
     budget, and a route that cannot work must say so instead of crashing. */
  if (!accountsOpen(env)) return fail(ACCOUNTS_CLOSED.message, ACCOUNTS_CLOSED.status);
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
  // Count the attempt before the duplicate check. It used to be noted only after
  // it, so a repeated sign-up for an existing address answered 409 and was never
  // counted: the fifth-attempt limit could not be reached and the form could be
  // used to hammer the server (and the KDF) forever. Every attempt on an address
  // now counts, whether it ends in a new account or in a duplicate refusal.
  await noteAttempt(env, 'register', email);
  if (await findUser(env, email)) return fail('البريد ده مسجل بالفعل. جرّب تسجيل الدخول', 409);
  /* The hash is inside the deployment's CPU budget (see _auth.js), but a route that
     cannot finish must still answer instead of dying with error 1101. */
  let passwordHash;
  try {
    passwordHash = await hashPassword(password);
  } catch {
    return fail(ACCOUNTS_CLOSED.message, ACCOUNTS_CLOSED.status);
  }
  const user = {
    id: randomId(12),
    email,
    name,
    password: passwordHash,
    createdAt: new Date().toISOString(),
  };
  await env.ORDERS.put(userKey(email), JSON.stringify(user));
  /* An account made after the order should still see that order on «طلباتي» the
     moment it exists, not after a second sign-in. This is the one scan an account
     ever costs: every order placed after it is linked as it is created. */
  await linkOrdersToAccount(env, user);
  const sid = await createSession(env, email);
  return json({user: publicUser(user)}, 201, {'set-cookie': sessionCookie(sid)});
}
