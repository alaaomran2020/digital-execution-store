// GET /api/download?ref=…&t=… — verified server-side, then the file is streamed.
// The file never has a stable public URL: only this endpoint can reach it.
import {fail, verifyDelivery, readOrder, resolveFile, bumpStats, orderSlugs, readFile, fileStoreKind} from './_lib.js';

export async function onRequestGet({request, env, waitUntil}) {
  const url = new URL(request.url);
  const reference = url.searchParams.get('ref') || '';
  const token = url.searchParams.get('t') || '';
  const probe = url.searchParams.get('check') === '1';
  const check = await verifyDelivery(env, token, {reference});
  if (probe) {
    // The delivery page asks this before showing a download button.
    if (!check.ok) return fail(check.reason, check.status || 403);
    return new Response(JSON.stringify({ok: true, reference, expiresAt: check.record.expiresAt}), {status: 200, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}});
  }
  if (!check.ok) return fail(check.reason, check.status || 403);
  if (fileStoreKind(env) === 'none') return fail('file storage is not configured', 503);
  const order = await readOrder(env, reference);
  if (!order) return fail('not found', 404);
  const resolved = await resolveFile(env, order);
  if (!resolved.ready) return fail(resolved.reason || 'file not found', 404);
  const key = resolved.key;
  // R2 when the deployment has it, KV when it does not. Same bytes either way.
  const object = await readFile(env, key);
  if (!object) return fail('file not found', 404);
  // A real download happened: count it against the product(s) in this order.
  // The count never stands between a paying buyer and the file they paid for. It
  // runs after the response when the runtime gives us waitUntil, and any failure
  // (KV write quota, two writes on the same key inside one second) is swallowed.
  const counted = bumpStats(env, orderSlugs(order)).catch(() => {});
  if (typeof waitUntil === 'function') waitUntil(counted);
  else await counted;
  return new Response(object.body, {
    headers: {
      'content-type': object.contentType || 'application/octet-stream',
      'content-disposition': `attachment; filename="${key.split('/').pop()}"`,
      'cache-control': 'no-store',
    },
  });
}
