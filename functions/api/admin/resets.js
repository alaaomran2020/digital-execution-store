import {json, fail, listAll} from '../_lib.js';
import {adminGate} from '../_lib.js';
import {normaliseEmail, validEmail, findUser, randomId, sha256, resetKey, sameOrigin, requireJson} from '../_auth.js';

const TTL_MINUTES = 30;

/* The seller issues the reset link and gets it once, in the response. Only the
 * hash is stored, so the link cannot be read back later — if it is lost, issue
 * another one. Nothing here can read or set a password. */
export async function onRequestPost({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  const body = await request.json().catch(() => null);
  const email = normaliseEmail(body?.email);
  if (!validEmail(email)) return fail('اكتب بريد إلكتروني صحيح', 400);
  const user = await findUser(env, email);
  if (!user) return fail('مفيش حساب بالبريد ده', 404);
  const token = randomId(24);
  const expiresAt = new Date(Date.now() + TTL_MINUTES * 60000).toISOString();
  await env.ORDERS.put(resetKey(await sha256(token)), JSON.stringify({email, createdAt: new Date().toISOString(), expiresAt, used: false}), {expirationTtl: TTL_MINUTES * 60});
  await env.ORDERS.put(`resetreq:${email}`, JSON.stringify({email, token, expiresAt, requestedAt: new Date().toISOString()}), {expirationTtl: TTL_MINUTES * 60});
  return json({email, link: `/reset/?t=${encodeURIComponent(token)}`, expiresAt});
}

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  const rows = [];
  for (const {name} of (await listAll(env, 'resetreq:')).slice(0, 900)) {
    const raw = await env.ORDERS.get(name);
    if (raw) rows.push(JSON.parse(raw));
  }
  return json({count: rows.length, requests: rows});
}
