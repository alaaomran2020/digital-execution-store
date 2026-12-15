// GET /api/admin/orders?limit=50&cursor=… — the seller's list, one page at a time.
//
// Two numbers, both honest: `count` is how many orders the store holds (counted
// from key pages, no value reads), and `orders` is the page in front of the seller.
// Each order carries its own file state, so the panel does not ask once per order.
import {json, fail, adminGate, readOrder, fileStateForOrder, listAll} from '../_lib.js';

const MAX_PAGE = 100;
const DEFAULT_PAGE = 50;

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);

  const url = new URL(request.url);
  const limit = Math.max(1, Math.min(MAX_PAGE, Number(url.searchParams.get('limit')) || DEFAULT_PAGE));
  const cursor = url.searchParams.get('cursor') || undefined;
  const page = await env.ORDERS.list({prefix: 'order:', limit, cursor});

  const productFiles = new Map();
  const orders = (await Promise.all(page.keys.map(async (key) => {
    const order = await readOrder(env, key.name.slice('order:'.length));
    if (!order) return null;
    // The row in the key's metadata says whether this order has a package of its
    // own, so an order that does not skips a read it would otherwise waste.
    const hasOwn = key.metadata ? Boolean(key.metadata.f) : null;
    const file = await fileStateForOrder(env, order, productFiles, hasOwn);
    return {
      ...order,
      file: {ready: Boolean(file.ready), size: file.size ?? null, source: file.source || null, reason: file.ready ? null : (file.reason || null)},
    };
  }))).filter(Boolean);

  orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const count = (await listAll(env, 'order:')).length;
  return json({
    count,
    orders,
    limit,
    nextCursor: page.list_complete === false ? page.cursor : null,
  }, 200, {'cache-control': 'no-store'});
}
