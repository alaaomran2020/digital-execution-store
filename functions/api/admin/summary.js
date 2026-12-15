// GET /api/admin/summary — the numbers the seller actually needs, all of them
// counted from the orders on the server. Nothing is seeded and nothing is
// estimated: an order that is not confirmed is not counted as revenue.
//
// The counting reads the compact row each order keeps in its key metadata, so a
// store with a thousand orders costs one page of keys, not a thousand value reads.
// Product names come from the catalogue; the money comes from the price each line
// was sold at, which the row carries.
import {json, fail, adminGate, listOrderRows, listAll, loadCatalogue} from '../_lib.js';

const DAY = 86400000;
const dayKey = (iso) => String(iso || '').slice(0, 10);

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);

  const {rows, partial} = await listOrderRows(env);
  let catalogue = new Map();
  try { catalogue = await loadCatalogue(env, request); } catch { catalogue = new Map(); }
  const nameOf = (slug) => catalogue.get(slug)?.name || slug;

  const byState = {};
  let confirmedRevenue = 0;
  let pendingRevenue = 0;
  const perProduct = new Map();
  const perDay = new Map();
  const buyers = new Set();

  for (const row of rows) {
    byState[row.s] = (byState[row.s] || 0) + 1;
    const total = Number(row.t || 0);
    if (row.s === 'paid' || row.s === 'delivered') confirmedRevenue += total;
    if (row.s === 'awaiting_payment') pendingRevenue += total;
    if (row.e) buyers.add(String(row.e).toLowerCase());
    const day = dayKey(row.c);
    perDay.set(day, (perDay.get(day) || 0) + 1);
    for (const [slug, qty, price] of (row.i || [])) {
      const product = perProduct.get(slug) || {slug, name: nameOf(slug), orders: 0, qty: 0, confirmed: 0};
      product.orders += 1;
      product.qty += Number(qty || 0);
      if (row.s === 'paid' || row.s === 'delivered') product.confirmed += Number(price || 0) * Number(qty || 0);
      perProduct.set(slug, product);
    }
  }

  // downloads are the real counter the catalogue already reads
  const downloads = {};
  for (const {name} of await listAll(env, 'stats:')) {
    const slug = name.slice('stats:'.length);
    downloads[slug] = Number((await env.ORDERS.get(name)) || 0) || 0;
  }
  for (const row of perProduct.values()) row.downloads = downloads[row.slug] || 0;

  const accounts = (await listAll(env, 'user:')).length;
  const resets = (await listAll(env, 'resetreq:')).length;
  const since = Date.now() - 30 * DAY;
  const last30 = [...perDay.entries()].filter(([day]) => Date.parse(day) >= since).sort((a, b) => a[0].localeCompare(b[0]));

  const products = [...perProduct.values()].sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name, 'ar'));

  return json({
    orders: {total: rows.length, byState, confirmedRevenue, pendingRevenue},
    accounts,
    pendingResets: resets,
    buyers: buyers.size,
    products,
    daily: last30,
    partial,
    generatedAt: new Date().toISOString(),
  }, 200, {'cache-control': 'no-store'});
}
