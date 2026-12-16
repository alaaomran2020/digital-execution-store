// POST /api/admin/confirm {reference, hours?} — the only path to "paid".
// Confirming also mints the buyer's download link, so the buyer's own order page
// has the file ready without the seller doing anything else.
import {json, fail, adminGate, confirmPayment, deliveryView} from '../_lib.js';

export async function onRequestPost({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  let body;
  try { body = await request.json(); } catch { return fail('invalid json'); }
  const result = await confirmPayment(env, String(body?.reference || ''), body?.hours);
  if (result.error) return fail(result.error, result.status || 400);
  const download = await deliveryView(env, result.order, new URL(request.url).origin);
  return json({
    reference: result.order.reference,
    state: result.order.state,
    payment: result.order.payment,
    download,
    alreadyConfirmed: Boolean(result.alreadyConfirmed),
    warning: result.warning || null,
  });
}
