import {json, fail} from '../_lib.js';
import {currentUser, publicUser, accountOrdersKey} from '../_auth.js';
import {readOrder, resolveFile} from '../_lib.js';

export async function onRequestGet({request, env}) {
  if (!env.ORDERS) return fail('accounts are not configured', 503);
  const user = await currentUser(env, request);
  if (!user) return fail('unauthorized', 401);
  const refs = JSON.parse((await env.ORDERS.get(accountOrdersKey(user.email))) || '[]');
  const orders = [];
  for (const reference of refs.slice(0, 100)) {
    const order = await readOrder(env, reference);
    if (!order) continue;
    const file = await resolveFile(env, order);
    orders.push({
      reference: order.reference,
      state: order.state,
      createdAt: order.createdAt,
      items: order.items.map((item) => ({name: item.name, qty: item.qty, price: item.price})),
      total: order.totals?.total ?? null,
      paid: order.state === 'paid' || order.state === 'delivered',
      fileReady: Boolean(file.ready),
      downloadLink: order.state === 'paid' && file.ready && order.delivery?.token ? `/api/download?ref=${encodeURIComponent(order.reference)}&t=${encodeURIComponent(order.delivery.token)}` : null,
    });
  }
  orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return json({user: publicUser(user), orders});
}
