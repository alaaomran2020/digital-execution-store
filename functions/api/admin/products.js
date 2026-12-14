// GET  /api/admin/products  — every published product with its file state, sales
//                             and whether the seller has switched it off.
// PUT  /api/admin/products  — {slug, available} switches ordering off/on.
//
// The catalogue itself is a static file, so this cannot rewrite the shop window.
// What it does is authoritative where it matters: the server refuses new orders
// for a product the seller has switched off, and says why. The page catches up
// on the next build.
import {json, fail, loadCatalogue, libraryState} from '../_lib.js';
import {adminGate} from '../_lib.js';

const overrideKey = (slug) => `productoff:${slug}`;

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  let catalogue;
  try { catalogue = await loadCatalogue(env, request); } catch { return fail('catalogue unavailable', 503); }
  const library = await libraryState(env, catalogue);
  const libraryBySlug = new Map(library.map((row) => [row.slug, row]));

  const orders = [];
  for (const {name} of (await env.ORDERS.list({prefix: 'order:'})).keys) {
    const raw = await env.ORDERS.get(name);
    if (raw) orders.push(JSON.parse(raw));
  }
  const downloads = {};
  for (const {name} of (await env.ORDERS.list({prefix: 'stats:'})).keys) {
    downloads[name.slice('stats:'.length)] = Number((await env.ORDERS.get(name)) || 0) || 0;
  }

  const rows = [];
  for (const [slug, product] of catalogue) {
    const off = await env.ORDERS.get(overrideKey(slug));
    const mine = orders.filter((order) => (order.items || []).some((item) => item.slug === slug));
    const confirmed = mine.filter((order) => order.state === 'paid' || order.state === 'delivered');
    const file = libraryBySlug.get(slug) || {ready: false, size: null, uploaded: null};
    rows.push({
      slug,
      name: product.name,
      price: Number(product.price),
      file: {ready: Boolean(file.ready), size: file.size ?? null, uploaded: file.uploaded ?? null},
      orders: mine.length,
      confirmedOrders: confirmed.length,
      confirmedRevenue: confirmed.reduce((sum, order) => sum + Number(order.totals?.total || 0), 0),
      downloads: downloads[slug] || 0,
      available: !off,
      offReason: off ? (JSON.parse(off).note || '') : '',
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return json({count: rows.length, products: rows}, 200, {'cache-control': 'no-store'});
}

export async function onRequestPut({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  const body = await request.json().catch(() => null);
  const slug = String(body?.slug || '');
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) return fail('invalid slug', 400);
  let catalogue;
  try { catalogue = await loadCatalogue(env, request); } catch { return fail('catalogue unavailable', 503); }
  if (!catalogue.has(slug)) return fail('unknown product', 404);
  if (body.available === false) {
    const note = String(body.note || '').slice(0, 120);
    await env.ORDERS.put(overrideKey(slug), JSON.stringify({available: false, note, at: new Date().toISOString()}));
    return json({slug, available: false, note});
  }
  await env.ORDERS.delete(overrideKey(slug));
  return json({slug, available: true});
}
