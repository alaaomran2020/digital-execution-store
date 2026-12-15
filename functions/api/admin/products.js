// GET  /api/admin/products  — every published product with its file state, sales
//                             and whether the seller has switched it off.
// PUT  /api/admin/products  — {slug, available} switches ordering off/on.
//
// The catalogue itself is a static file, so this cannot rewrite the shop window.
// What it does is authoritative where it matters: the server refuses new orders
// for a product the seller has switched off, and says why. The page catches up
// on the next build.
//
// Sales come from the compact row each order keeps in its key metadata: one page of
// keys, not a read per order.
import {json, fail, loadCatalogue, libraryState, adminGate, listOrderRows, listAll} from '../_lib.js';

const overrideKey = (slug) => `productoff:${slug}`;

/* A stored override that cannot be parsed still means "off": the key exists, so the
   seller switched the product off. Reading it must never take the screen down. */
const readOverride = (raw) => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {available: false, note: ''};
  } catch {
    return {available: false, note: ''};
  }
};

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  let catalogue;
  try { catalogue = await loadCatalogue(env, request); } catch { return fail('catalogue unavailable', 503); }
  const library = await libraryState(env, catalogue);
  const libraryBySlug = new Map(library.map((row) => [row.slug, row]));

  const {rows} = await listOrderRows(env);
  const downloads = {};
  for (const {name} of await listAll(env, 'stats:')) {
    downloads[name.slice('stats:'.length)] = Number((await env.ORDERS.get(name)) || 0) || 0;
  }

  const products = [];
  for (const [slug, product] of catalogue) {
    const off = readOverride(await env.ORDERS.get(overrideKey(slug)));
    let orders = 0;
    let confirmedOrders = 0;
    let confirmedRevenue = 0;
    for (const row of rows) {
      const line = (row.i || []).find((item) => item[0] === slug);
      if (!line) continue;
      // A cancelled order is history, not a sale: counting it here made a product
      // card read "1 order" for an order that was cancelled. The summary still
      // counts every order, cancelled included.
      if (row.s !== 'cancelled') orders += 1;
      if (row.s === 'paid' || row.s === 'delivered') {
        confirmedOrders += 1;
        confirmedRevenue += Number(line[2] || 0) * Number(line[1] || 0);
      }
    }
    const file = libraryBySlug.get(slug) || {ready: false, size: null, uploaded: null};
    products.push({
      slug,
      name: product.name,
      price: Number(product.price),
      file: {ready: Boolean(file.ready), size: file.size ?? null, uploaded: file.uploaded ?? null},
      orders,
      confirmedOrders,
      confirmedRevenue,
      downloads: downloads[slug] || 0,
      available: !off,
      offReason: off ? String(off.note || '') : '',
    });
  }
  products.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return json({count: products.length, products}, 200, {'cache-control': 'no-store'});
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
