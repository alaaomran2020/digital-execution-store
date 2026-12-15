// POST /api/track — the first-party collector for the funnel events the browser
// already produces (see assets/analytics/measure.js).
//
// Where the numbers go, in order of preference:
//   1. Analytics Engine (env.ANALYTICS) when the binding exists: one write per
//      event, no read-modify-write, queryable later.
//   2. KV (env.ORDERS) as an exact fallback: one key per event, never a counter.
//      KV has no atomic increment, so counting events by incrementing a number
//      would lose one every time two visitors land together. One key per event
//      cannot lose an increment; the count is a key list, and the event name
//      lives in the key's metadata so counting costs no value reads.
//
// With neither binding the endpoint still answers 204 and says so in the
// `x-de-track` header. It does not pretend to have stored anything.
import {fail} from './_lib.js';
import {sameOrigin, requireJson} from './_auth.js';

const MAX_EVENTS = 20;
const MAX_BODY = 16 * 1024;
const NAME = /^[a-z][a-z0-9_]{1,39}$/;
const MAX_STRING = 120;
const FIELDS = [
  'product_slug', 'product_name', 'source', 'cta_location', 'label', 'funnel_stage',
  'category', 'filter', 'query_length', 'results', 'active', 'favorites_count',
  'legacy_event', 'order_state', 'error_code', 'items', 'guide_slug', 'version',
];
const NUMERIC = new Set(['query_length', 'results', 'favorites_count', 'items']);
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;
const PHONE = /\+?[\d\u0660-\u0669\u06F0-\u06F9][\d\u0660-\u0669\u06F0-\u06F9\s\-()]{8,}/;
// Events are kept for 90 days, then they expire on their own.
const RETENTION_SECONDS = 90 * 24 * 60 * 60;

/* Same rule as the browser: a value that looks like an email or a phone number is
   dropped. The client already drops it; this is the server refusing to trust that. */
function clean(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_STRING);
  if (!text) return '';
  if (EMAIL.test(text) || PHONE.test(text)) return '';
  return text;
}

function normalise(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.event || '');
  if (!NAME.test(name)) return null;
  const event = {event: name};
  for (const key of FIELDS) {
    if (raw[key] === undefined) continue;
    const value = clean(raw[key]);
    if (value !== '') event[key] = value;
  }
  for (const key of NUMERIC) {
    if (event[key] === undefined) continue;
    const number = Number(event[key]);
    if (Number.isFinite(number)) event[key] = number; else delete event[key];
  }
  const value = Number(raw.value);
  if (Number.isFinite(value) && value >= 0) { event.value = value; event.currency = 'EGP'; }
  event.path = clean(raw.path);
  event.landing_path = clean(raw.landing_path);
  event.session_id = clean(raw.session_id).slice(0, 64);
  event.ts = clean(raw.ts).slice(0, 32);
  return event;
}

/* One key per event, under evt:<yyyymmdd>:<time>:<random>. The event name and
   session live in the metadata so /api/admin/events can count a window from the
   key list alone, without reading a single value. */
async function writeKv(env, events) {
  const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  let written = 0;
  for (const event of events) {
    const id = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
    const key = `evt:${day}:${Date.now().toString(36)}:${id}`;
    try {
      await env.ORDERS.put(key, JSON.stringify(event), {
        expirationTtl: RETENTION_SECONDS,
        metadata: {e: event.event, p: event.product_slug || '', s: event.session_id || '', t: event.ts || ''},
      });
      written += 1;
    } catch { /* a measurement that cannot be written never breaks the page */ }
  }
  return written;
}

export async function onRequestPost({request, env}) {
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  const body = await request.text();
  if (!body || body.length > MAX_BODY) return fail('body too large', 413);
  let payload;
  try { payload = JSON.parse(body); } catch { return fail('invalid json'); }
  const list = Array.isArray(payload?.events) ? payload.events : null;
  if (!list || !list.length) return fail('no events');
  if (list.length > MAX_EVENTS) return fail('too many events', 413);
  const events = list.map(normalise).filter(Boolean);
  if (!events.length) return fail('no valid events');

  if (env?.ANALYTICS && typeof env.ANALYTICS.writeDataPoint === 'function') {
    for (const event of events) {
      env.ANALYTICS.writeDataPoint({
        indexes: [event.event],
        blobs: [
          event.path || '', event.source || '', event.product_slug || '',
          event.utm_source || '', event.utm_medium || '', event.utm_campaign || '',
          event.cta_location || '', event.session_id || '', event.funnel_stage || '',
        ],
        doubles: [Number(event.value) || 0],
      });
    }
    return new Response(null, {status: 204, headers: {'x-de-track': 'recorded'}});
  }

  if (env?.ORDERS && typeof env.ORDERS.put === 'function') {
    const written = await writeKv(env, events);
    return new Response(null, {status: 204, headers: {'x-de-track': `recorded-kv:${written}`}});
  }

  return new Response(null, {status: 204, headers: {'x-de-track': 'unconfigured'}});
}

export async function onRequestGet() { return fail('use POST', 405); }
export async function onRequestOptions() { return new Response(null, {status: 204}); }
