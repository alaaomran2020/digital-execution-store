// GET /api/download?ref=…&t=… — verified server-side, then the file is streamed.
// The file never has a stable public URL: only this endpoint can reach it.
import {fail, verifyDelivery, readOrder, resolveFile, bumpStats, bumpOrderDownloads, orderSlugs, readFile, fileStoreKind} from './_lib.js';

/* What the download is called. A product order names the product; an order that has
   its own package names the order. Never "package.zip" for everything, because a
   buyer with two products in one week would then hold two identical names. */
const deliveredName = (resolved, order) => {
  const slug = resolved?.slug || (orderSlugs(order).length === 1 ? orderSlugs(order)[0] : '');
  const base = slug || String(order?.reference || 'order').toLowerCase();
  return `${base.replace(/[^a-z0-9-]/gi, '')}-package.zip`;
};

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
  // and against this order, so cancelling it can take its downloads back off
  const countedForOrder = bumpOrderDownloads(env, order.reference).catch(() => {});
  if (typeof waitUntil === 'function') { waitUntil(counted); waitUntil(countedForOrder); }
  else { await counted; await countedForOrder; }
  return new Response(object.body, {
    headers: {
      'content-type': object.contentType || 'application/octet-stream',
      // The buyer should be able to tell, from the file's own name, that this is the
      // product they paid for and not some other order's package.
      'content-disposition': `attachment; filename="${deliveredName(resolved, order)}"`,
      'cache-control': 'no-store',
    },
  });
}
