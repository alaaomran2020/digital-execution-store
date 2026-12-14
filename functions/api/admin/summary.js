// GET /api/admin/summary — the numbers the seller actually needs, all of them
// counted from the orders on the server. Nothing is seeded and nothing is
// estimated: an order that is not confirmed is not counted as revenue.
import {json, fail, readOrder} from '../_lib.js';
import {adminGate} from '../_lib.js';

const DAY = 86400000;
const dayKey = (iso) => String(iso || '').slice(0, 10);

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);

  const orders = [];
  for (const {name} of (await env.ORDERS.list({prefix: 'order:'})).keys) {
    const raw = await env.ORDERS.get(name);
    if (raw) orders.push(JSON.parse(raw));
  }

  const byState = {};
  let confirmedRevenue = 0;
  let pendingRevenue = 0;
  const perProduct = new Map();
  const perDay = new Map();
  const buyers = new Set();

  for (const order of orders) {
    byState[order.state] = (byState[order.state] || 0) + 1;
    const total = Number(order.totals?.total || 0);
    if (order.state === 'paid' || order.state === 'delivered') confirmedRevenue += total;
    if (order.state === 'awaiting_payment') pendingRevenue += total;
    if (order.customer?.email) buyers.add(String(order.customer.email).toLowerCase());
    const day = dayKey(order.createdAt);
    perDay.set(day, (perDay.get(day) || 0) + 1);
    for (const item of order.items || []) {
      const row = perProduct.get(item.slug) || {slug: item.slug, name: item.name, orders: 0, qty: 0, confirmed: 0};
      row.orders += 1;
      row.qty += Number(item.qty || 0);
      if (order.state === 'paid' || order.state === 'delivered') row.confirmed += Number(item.price || 0) * Number(item.qty || 0);
      perProduct.set(item.slug, row);
    }
  }

  // downloads are the real counter the catalogue already reads
  const downloads = {};
  for (const {name} of (await env.ORDERS.list({prefix: 'stats:'})).keys) {
    const slug = name.slice('stats:'.length);
    downloads[slug] = Number((await env.ORDERS.get(name)) || 0) || 0;
  }
  for (const row of perProduct.values()) row.downloads = downloads[row.slug] || 0;

  const accounts = (await env.ORDERS.list({prefix: 'user:'})).keys.length;
  const resets = (await env.ORDERS.list({prefix: 'resetreq:'})).keys.length;
  const since = Date.now() - 30 * DAY;
  const last30 = [...perDay.entries()].filter(([day]) => Date.parse(day) >= since).sort((a, b) => a[0].localeCompare(b[0]));

  const products = [...perProduct.values()].sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name, 'ar'));

  return json({
    orders: {total: orders.length, byState, confirmedRevenue, pendingRevenue},
    accounts,
    pendingResets: resets,
    buyers: buyers.size,
    products,
    daily: last30,
    generatedAt: new Date().toISOString(),
  }, 200, {'cache-control': 'no-store'});
}
