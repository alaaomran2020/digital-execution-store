// GET /api/admin/orders — the seller's list. Gated by the passphrase header.
import {json, fail, adminGate, readOrder} from '../_lib.js';

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  const list = await env.ORDERS.list({prefix: 'order:'});
  const orders = [];
  for (const key of list.keys) {
    const order = await readOrder(env, key.name.slice('order:'.length));
    if (order) orders.push(order);
  }
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json({count: orders.length, orders});
}
