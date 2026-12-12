// POST   /api/admin/delivery {reference, hours} — issue a short-lived link
// DELETE /api/admin/delivery {reference}        — revoke it
import {json, fail, sellerGate, issueDelivery, revokeDelivery} from '../_lib.js';

export async function onRequestPost({request, env}) {
  const gate = sellerGate(request, env);
  if (!gate.ok) return fail(gate.message, gate.status);
  let body;
  try { body = await request.json(); } catch { return fail('invalid json'); }
  const result = await issueDelivery(env, String(body?.reference || ''), body?.hours);
  if (result.error) return fail(result.error, result.status || 400);
  const url = new URL(request.url);
  const link = `${url.origin}/api/download?ref=${encodeURIComponent(result.order.reference)}&t=${encodeURIComponent(result.token)}`;
  return json({reference: result.order.reference, state: result.order.state, expiresAt: result.expiresAt, link});
}

export async function onRequestDelete({request, env}) {
  const gate = sellerGate(request, env);
  if (!gate.ok) return fail(gate.message, gate.status);
  let body;
  try { body = await request.json(); } catch { return fail('invalid json'); }
  const result = await revokeDelivery(env, String(body?.reference || ''));
  if (result.error) return fail(result.error, result.status || 400);
  return json({reference: result.order.reference, revokedAt: result.order.delivery.revokedAt});
}
