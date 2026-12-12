// POST /api/admin/confirm {reference} — the only path to "paid".
import {json, fail, sellerGate, confirmPayment} from '../_lib.js';

export async function onRequestPost({request, env}) {
  const gate = sellerGate(request, env);
  if (!gate.ok) return fail(gate.message, gate.status);
  let body;
  try { body = await request.json(); } catch { return fail('invalid json'); }
  const result = await confirmPayment(env, String(body?.reference || ''));
  if (result.error) return fail(result.error, result.status || 400);
  return json({reference: result.order.reference, state: result.order.state, payment: result.order.payment});
}
