// GET /api/admin/events?days=7&limit=50
//
// The read path for the first-party measurement the store collects: page views,
// product views, add to cart, checkout submits, order created, downloads, and the
// rest of the funnel.
//
// Where the numbers come from: /api/track keeps one aggregated record per day
// (`trk:<yyyymmdd>`) with a counter per event type, a counter per product and the
// sessions it saw, because one key per event could exhaust the day's KV write
// quota and stop ordering. This endpoint reads those daily records — a window of
// seven days is seven reads — and reports the counters as they are.
//
// Two honest details:
//   - above 40 writes a day the collector samples one request in four and weights
//     it by four, so a day's totals are a fair estimate rather than an exact count.
//     `sampling` says when that applies; nothing here inflates a number.
//   - events written by the previous collector (`evt:<day>:…`, one key per event)
//     are still counted until they expire, so the change does not blank the panel.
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
  const inWindow = (day) => day >= from && day <= to;

  const counts = {};
  const perDay = {};
  const products = {};
  const samples = [];
  let total = 0;
  let sessions = 0;
  let approximate = false;
  let legacy = 0;

  /* ---------- the aggregated daily records ---------- */
  const dailyKeys = (await listAll(env, 'trk:', {maxPages: 20}))
    .filter((key) => inWindow(key.name.slice('trk:'.length, 'trk:'.length + 8)))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const key of dailyKeys) {
    const raw = await env.ORDERS.get(key.name);
    if (!raw) continue;
    let record;
    try { record = JSON.parse(raw); } catch { continue; }
    const day = key.name.slice('trk:'.length, 'trk:'.length + 8);
    const events = Number(record.events || 0);
    total += events;
    perDay[day] = (perDay[day] || 0) + events;
    if (Number(record.stride || 1) > 1) approximate = true;
    for (const [name, value] of Object.entries(record.byEvent || {})) counts[name] = (counts[name] || 0) + Number(value || 0);
    for (const [slug, value] of Object.entries(record.byProduct || {})) products[slug] = (products[slug] || 0) + Number(value || 0);
    sessions += Object.keys(record.sessions || {}).length;
    for (const event of (record.ring || [])) samples.push({day, ...event});
  }

  /* ---------- events the previous collector wrote, until they expire ---------- */
  const legacyKeys = (await listAll(env, 'evt:', {maxPages: 20}))
    .filter((key) => inWindow(key.name.slice('evt:'.length, 'evt:'.length + 8)))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const key of legacyKeys) {
    const meta = key.metadata || {};
    const name = meta.e || 'unknown';
    counts[name] = (counts[name] || 0) + 1;
    if (meta.p) products[meta.p] = (products[meta.p] || 0) + 1;
    const day = key.name.slice('evt:'.length, 'evt:'.length + 8);
    perDay[day] = (perDay[day] || 0) + 1;
    total += 1;
    legacy += 1;
  }
  if (legacy) sessions += new Set(legacyKeys.map((key) => key.metadata?.s).filter(Boolean)).size;

  const sample = [];
  for (const key of legacyKeys.slice(-limit)) {
    const raw = await env.ORDERS.get(key.name);
    if (!raw) continue;
    try { sample.push(JSON.parse(raw)); } catch { /* a broken record is no record */ }
  }
  sample.push(...samples.slice(-Math.max(0, limit - sample.length)));

  const funnel = {};
  for (const [event, label] of FUNNEL) funnel[event] = {label, count: counts[event] || 0};

  return json({
    window: {days, from, to},
    total,
    uniqueSessions: sessions,
    counts,
    funnel,
    perDay,
    products,
    sample,
    sampling: {
      approximate,
      note: approximate
        ? 'above 40 recorded requests a day the collector counts one request in four and weights it by four: treat these as estimates'
        : 'exact: every recorded request was counted',
    },
    sources: {
      orders: '/api/admin/summary',
      downloads: '/api/stats?slug=<slug>',
      note: 'orders, revenue and downloads are counted there, not here',
    },
    generatedAt: new Date().toISOString(),
  });
}
