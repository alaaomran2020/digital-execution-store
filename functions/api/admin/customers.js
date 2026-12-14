// GET /api/admin/customers?q=…  — accounts and buyers, never a password field.
// A buyer who ordered without an account still shows up, marked as such, because
// the seller needs the whole picture to answer a WhatsApp message.
import {json, fail} from '../_lib.js';
import {adminGate} from '../_lib.js';

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);
  const q = String(new URL(request.url).searchParams.get('q') || '').trim().toLowerCase();

  const accounts = new Map();
  for (const {name} of (await env.ORDERS.list({prefix: 'user:'})).keys) {
    const raw = await env.ORDERS.get(name);
    if (!raw) continue;
    const user = JSON.parse(raw);
    accounts.set(user.email, {email: user.email, name: user.name || '', createdAt: user.createdAt, hasAccount: true, orders: 0, confirmed: 0, lastOrderAt: null, phone: ''});
  }

  for (const {name} of (await env.ORDERS.list({prefix: 'order:'})).keys) {
    const raw = await env.ORDERS.get(name);
    if (!raw) continue;
    const order = JSON.parse(raw);
    const email = String(order.customer?.email || '').toLowerCase();
    const key = email || `بدون بريد: ${order.customer?.phone || order.reference}`;
    const row = accounts.get(key) || {email: key, name: order.customer?.name || '', createdAt: null, hasAccount: false, orders: 0, confirmed: 0, lastOrderAt: null, phone: ''};
    row.orders += 1;
    if (order.state === 'paid' || order.state === 'delivered') row.confirmed += Number(order.totals?.total || 0);
    if (!row.lastOrderAt || String(order.createdAt) > row.lastOrderAt) row.lastOrderAt = order.createdAt;
    if (order.customer?.phone && !row.phone) row.phone = order.customer.phone;
    if (order.customer?.name && !row.name) row.name = order.customer.name;
    accounts.set(key, row);
  }

  let rows = [...accounts.values()];
  if (q) rows = rows.filter((row) => `${row.email} ${row.name} ${row.phone}`.toLowerCase().includes(q));
  rows.sort((a, b) => b.orders - a.orders || a.email.localeCompare(b.email));
  // the phone is the seller's own order data; nothing else about the account leaves
  return json({count: rows.length, customers: rows.slice(0, 200)}, 200, {'cache-control': 'no-store'});
}
