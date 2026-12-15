// GET /api/admin/events?days=7&limit=50
//
// The read path for the first-party measurement the store already collects:
// page views, product views, add to cart, checkout submits, order created,
// downloads, and the rest of the funnel. Counts come from the key metadata
// /api/track writes (evt:<day>:<time>:<id>), so a window of events costs a key
// list and no value reads; only the small sample at the end reads values.
//
// Orders, revenue and downloads are NOT recounted here. They live in
// /api/admin/summary and /api/stats, which count them from the order store and
// the download counters; this endpoint reports the traffic side only and names
// those two sources rather than inventing a second set of numbers.
import {json, fail, adminGate, listAll} from '../_lib.js';

const MAX_DAYS = 90;
const MAX_SAMPLE = 200;

const dayKey = (date) => date.toISOString().slice(0, 10).replaceAll('-', '');
const FUNNEL = [
  ['store_view', 'page view'],
  ['product_view', 'product view'],
  ['add_to_cart', 'add to cart'],
  ['checkout_view', 'checkout view'],
  ['checkout_submit', 'checkout submit'],
  ['order_created', 'order created'],
  ['payment_instructions_view', 'payment instructions'],
  ['download_click', 'download click'],
];

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('analytics are not configured', 503);

  const url = new URL(request.url);
  const days = Math.min(MAX_DAYS, Math.max(1, Number(url.searchParams.get('days') || 7) || 7));
  const limit = Math.min(MAX_SAMPLE, Math.max(1, Number(url.searchParams.get('limit') || 50) || 50));

  const now = new Date();
  const from = dayKey(new Date(now.getTime() - (days - 1) * 86400000));
  const to = dayKey(now);

  const keys = (await listAll(env, 'evt:', {maxPages: 20}))
    .filter((key) => {
      const day = key.name.slice('evt:'.length, 'evt:'.length + 8);
      return day >= from && day <= to;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const counts = {};
  const sessions = new Set();
  const perDay = {};
  const products = {};
  for (const key of keys) {
    const meta = key.metadata || {};
    const name = meta.e || 'unknown';
    counts[name] = (counts[name] || 0) + 1;
    if (meta.s) sessions.add(meta.s);
    if (meta.p) products[meta.p] = (products[meta.p] || 0) + 1;
    const day = key.name.slice('evt:'.length, 'evt:'.length + 8);
    perDay[day] = (perDay[day] || 0) + 1;
  }

  const sample = [];
  for (const key of keys.slice(-limit)) {
    const raw = await env.ORDERS.get(key.name);
    if (!raw) continue;
    try { sample.push(JSON.parse(raw)); } catch { /* a broken record is no record */ }
  }

  const funnel = {};
  for (const [event, label] of FUNNEL) funnel[event] = {label, count: counts[event] || 0};

  return json({
    window: {days, from, to},
    total: keys.length,
    uniqueSessions: sessions.size,
    counts,
    funnel,
    perDay,
    products,
    sample,
    sources: {
      orders: '/api/admin/summary',
      downloads: '/api/stats?slug=<slug>',
      note: 'orders, revenue and downloads are counted there, not here',
    },
    generatedAt: new Date().toISOString(),
  });
}
