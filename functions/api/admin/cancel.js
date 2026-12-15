// POST /api/admin/cancel {reference, downloads?} — cancel an order.
// Cancelling revokes any link that was issued, marks the order cancelled and takes
// this order's downloads back off the product counters, so a test or a mistake does
// not stay in the revenue and download numbers for ever.
import {json, fail, adminGate, cancelOrder} from '../_lib.js';

export async function onRequestPost({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  let body;
  try { body = await request.json(); } catch { return fail('invalid json'); }
  const downloads = body && body.downloads !== undefined && body.downloads !== null ? Number(body.downloads) : undefined;
  const result = await cancelOrder(env, String(body?.reference || ''), {downloads});
  if (result.error) return fail(result.error, result.status || 400);
  return json({
    reference: result.order.reference,
    state: result.order.state,
    alreadyCancelled: Boolean(result.alreadyCancelled),
    corrected: result.corrected,
  });
}
