// POST /api/track — the first-party collector for the funnel events the browser
// already produces (see assets/analytics/measure.js).
//
// Where the numbers go, in order of preference:
//   1. Analytics Engine (env.ANALYTICS) when the binding exists: one write per
//      event, no read-modify-write, queryable later.
//   2. KV (env.ORDERS) as a fallback, aggregated: one record per day.
//
// Why it is aggregated, and why that matters to the shop
// ------------------------------------------------------
// Measurement and ordering share one KV namespace and one daily write quota (the
// Free plan allows 1,000 writes a day). The old collector wrote one key per event
// with no limit at all: 1,000 events were enough to exhaust the day's quota and
// stop every order, and roughly 50 POSTs of 20 events each did it. Measurement is
// allowed to be approximate; ordering is not allowed to stop. So this collector
// is built to a hard ceiling:
//
//   - at most 5 events per request (a bigger body is a client bug, not traffic);
//   - at most 60 events per caller address per hour and 120 per session per hour,
//     checked against the same daily record, so a burst costs a read and nothing
//     else once it is over the line;
//   - at most 150 KV writes a day for the whole collector, whatever the traffic.
//     After that the endpoint keeps answering 204 and records nothing, which
//     leaves the rest of the day's quota to orders;
//   - one write per recorded request, never one per event: the counters for every
//     event type, every product and every session live in that one record.
//
// Above the first 40 writes of a day the collector samples: one request in four
// is counted, with its events weighted by four, so the daily totals stay a fair
// estimate instead of stopping at lunchtime. `sampled` in the response says when
// that is happening, and /api/admin/events reports it rather than pretending the
// number is exact.
//
// With neither binding the endpoint still answers 204 and says so in the
// `x-de-track` header. It does not pretend to have stored anything.
import {fail} from './_lib.js';
import {sameOrigin, requireJson} from './_auth.js';

const MAX_EVENTS = 5;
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
// Records are kept for 90 days, then they expire on their own.
const RETENTION_SECONDS = 90 * 24 * 60 * 60;

/* The ceiling. 150 writes leaves 850 of the day's 1,000 for orders, delivery
   tokens, download counters and the seller's own panel. */
export const DAY_WRITE_BUDGET = 150;
const EXACT_WRITES = 40;          // exact counting for the first 40 writes of a day
const SAMPLE_STRIDE = 4;          // then one request in four, weighted by four
const CLIENT_EVENT_LIMIT = 60;    // events per caller address per hour
const SESSION_EVENT_LIMIT = 120;  // events per session per hour
const WINDOW_MS = 3600e3;
const CLIENTS_TRACKED = 20;
const SESSIONS_TRACKED = 20;
const RING = 20;                  // raw events kept for the panel's sample
export const TRACK_PREFIX = 'trk:';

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

export const dayKey = (date = new Date()) => date.toISOString().slice(0, 10).replaceAll('-', '');
const caller = (request) => String(request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim() || 'unknown';
const answer = (note) => new Response(null, {status: 204, headers: {'x-de-track': note}});

const emptyRecord = (day, now) => ({
  day,
  createdAt: new Date(now).toISOString(),
  writes: 0,
  events: 0,
  byEvent: {},
  byProduct: {},
  sessions: {},
  clients: {},
  ring: [],
});

/* The window counters are pruned on every write, so the record cannot grow past
   the two dozen callers and sessions it is asked to remember. */
function prune(map, now, limit) {
  const live = {};
  for (const [key, value] of Object.entries(map || {})) {
    if (Number(value?.resetAt || 0) > now) live[key] = value;
  }
  return Object.fromEntries(Object.entries(live)
    .sort((a, b) => Number(b[1].resetAt || 0) - Number(a[1].resetAt || 0))
    .slice(0, limit));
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
    return answer('recorded');
  }

  if (!env?.ORDERS || typeof env.ORDERS.put !== 'function') return answer('unconfigured');

  /* Every branch below ends in a 204. A measurement that cannot be written never
     breaks the page, and a measurement that is over its ceiling never costs the
     shop an order. */
  const now = Date.now();
  const day = dayKey();
  const key = `${TRACK_PREFIX}${day}`;
  let record = null;
  try {
    const raw = await env.ORDERS.get(key);
    record = raw ? JSON.parse(raw) : null;
  } catch { record = null; }
  if (!record || record.day !== day) record = emptyRecord(day, now);

  const client = caller(request);
  const session = events[0]?.session_id || '';
  const own = record.clients?.[client] && Number(record.clients[client].resetAt || 0) > now
    ? record.clients[client]
    : {count: 0, resetAt: now + WINDOW_MS};
  const mine = session
    ? (record.sessions?.[session] && Number(record.sessions[session].resetAt || 0) > now
      ? record.sessions[session]
      : {count: 0, resetAt: now + WINDOW_MS})
    : null;

  if (Number(own.count || 0) + events.length > CLIENT_EVENT_LIMIT) return answer('limited');
  if (mine && Number(mine.count || 0) + events.length > SESSION_EVENT_LIMIT) return answer('limited');
  if (Number(record.writes || 0) >= DAY_WRITE_BUDGET) return answer('budget');

  const stride = Number(record.writes || 0) < EXACT_WRITES ? 1 : SAMPLE_STRIDE;
  // A sampled-away request is dropped before anything is written: it costs the
  // read above and no write at all.
  if (stride > 1 && Math.random() >= 1 / stride) return answer(`sampled:${stride}`);

  own.count = Number(own.count || 0) + events.length;
  record.clients = prune({...(record.clients || {}), [client]: own}, now, CLIENTS_TRACKED);
  if (mine) {
    mine.count = Number(mine.count || 0) + events.length;
    record.sessions = prune({...(record.sessions || {}), [session]: mine}, now, SESSIONS_TRACKED);
  }
  record.byEvent = record.byEvent || {};
  record.byProduct = record.byProduct || {};
  for (const event of events) {
    record.byEvent[event.event] = (record.byEvent[event.event] || 0) + stride;
    if (event.product_slug) record.byProduct[event.product_slug] = (record.byProduct[event.product_slug] || 0) + stride;
  }
  record.ring = [...(record.ring || []), ...events].slice(-RING);
  record.writes = Number(record.writes || 0) + 1;
  record.events = Number(record.events || 0) + events.length * stride;
  record.stride = stride;
  record.updatedAt = new Date(now).toISOString();

  try {
    await env.ORDERS.put(key, JSON.stringify(record), {expirationTtl: RETENTION_SECONDS});
  } catch {
    // Fail open: the page keeps working and the count is lost.
    return answer('dropped');
  }
  return answer(`recorded-kv:${events.length}${stride > 1 ? `:x${stride}` : ''}`);
}

export async function onRequestGet() { return fail('use POST', 405); }
export async function onRequestOptions() { return new Response(null, {status: 204}); }
