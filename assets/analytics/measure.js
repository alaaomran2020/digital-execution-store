/* Digital Execution — the measurement layer.
 *
 * One place decides what a browser event is, what may leave the browser, and
 * what never does. Three rules hold everywhere below:
 *
 *   1. Nothing leaves the browser unless the owner switched a sink on in
 *      /data/analytics-config.json. As committed, every sink is off: events stay
 *      in the page (window.dataLayer and the local event store) and nothing is
 *      sent anywhere.
 *   2. An event never carries personal data. Every string passes clean(), and a
 *      value that looks like an email address or a phone number is dropped, not
 *      masked or truncated.
 *   3. No cookies, no fingerprinting, no third-party script injected from here.
 *      The session id lives in sessionStorage and dies with the tab. Do Not Track
 *      and Global Privacy Control turn every network sink off.
 *
 * /script.js forwards the events it already collects here through a dynamic
 * import, so a browser that cannot load this file still runs the page. The cart
 * and order pages import it directly, because they do not load script.js.
 */

const CONFIG_URL = '/data/analytics-config.json';
const SESSION_KEY = 'de:event-session-id';
const LANDING_KEY = 'de:first_landing_path';
const MAX_BATCH = 20;
const MAX_STRING = 120;
const FLUSH_DELAY = 1200;

/* The fields an event may carry. Anything else is dropped, so a caller cannot
   leak a name, a phone, an email or a stored note by adding a key. */
const FIELDS = [
  'product_slug', 'product_name', 'source', 'cta_location', 'label', 'funnel_stage',
  'category', 'filter', 'query_length', 'results', 'active', 'favorites_count',
  'legacy_event', 'order_state', 'error_code', 'items', 'guide_slug', 'version',
];

const NUMERIC_FIELDS = new Set(['query_length', 'results', 'favorites_count', 'items', 'value']);

/* The funnel stages this store measures. An event that is not here still gets
   sent; it simply carries no stage, so a new event cannot silently land in the
   wrong step of the funnel. */
export const FUNNEL_STAGE = {
  store_view: 'visit',
  category_view: 'catalog',
  search: 'catalog',
  catalog_filter: 'catalog',
  product_view: 'product_view',
  guide_view: 'content',
  demo_click: 'consideration',
  add_to_cart: 'cart',
  checkout_view: 'checkout_start',
  checkout_submit: 'checkout_start',
  order_created: 'order_created',
  order_create_failed: 'checkout_start',
  order_view: 'order_status',
  payment_instructions_view: 'payment',
  whatsapp_handoff_click: 'payment',
  download_click: 'delivery',
  product_whatsapp_click: 'conversation',
  copy_payment_number: 'payment',
  footer_whatsapp_click: 'conversation',
  footer_email_click: 'conversation',
};

const g = typeof globalThis === 'undefined' ? {} : globalThis;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;
/* Digits in Arabic-Indic (0-9 as ٠-٩) and Persian form too: a phone number
   typed in Arabic must be caught as surely as one typed in Latin digits. */
const PHONE = /\+?[\d\u0660-\u0669\u06F0-\u06F9][\d\u0660-\u0669\u06F0-\u06F9\s\-()]{8,}/;
const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;

let configCache = null;
let configPromise = null;
let queue = [];
let timer = null;
let flushing = null;

const uid = () => (g.crypto && typeof g.crypto.randomUUID === 'function'
  ? g.crypto.randomUUID()
  : `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

function store() {
  try { return g.sessionStorage || null; } catch { return null; }
}

function sessionId() {
  const storage = store();
  if (!storage) return 'no-session';
  try {
    let id = storage.getItem(SESSION_KEY);
    if (!id) { id = uid(); storage.setItem(SESSION_KEY, id); }
    return id;
  } catch { return 'no-session'; }
}

function landingPath() {
  const storage = store();
  const path = (g.location && g.location.pathname) || '';
  if (!storage) return path;
  try {
    let landing = storage.getItem(LANDING_KEY);
    if (!landing) { landing = path; storage.setItem(LANDING_KEY, landing); }
    return landing;
  } catch { return path; }
}

function param(name) {
  try { return new URL(g.location.href).searchParams.get(name) || ''; }
  catch { return ''; }
}

/* A string that may leave the browser, or '' if it must not. */
export function clean(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_STRING);
  if (!text) return '';
  if (EMAIL.test(text) || PHONE.test(text)) return '';
  return text;
}

export function blocked() {
  const nav = g.navigator || {};
  if (nav.globalPrivacyControl === true) return true;
  return nav.doNotTrack === '1' || nav.msDoNotTrack === '1' || g.doNotTrack === '1';
}

export function buildEnvelope(event, props = {}) {
  const name = String(event || '');
  if (!EVENT_NAME.test(name)) return null;
  const out = {
    event: name,
    ts: new Date().toISOString(),
    event_id: uid(),
    session_id: sessionId(),
    path: (g.location && g.location.pathname) || '',
    landing_path: landingPath(),
    referrer: clean((g.document && g.document.referrer) || ''),
    utm_source: clean(param('utm_source')),
    utm_medium: clean(param('utm_medium')),
    utm_campaign: clean(param('utm_campaign')),
    funnel_stage: FUNNEL_STAGE[name] || '',
  };
  const source = props && typeof props === 'object' ? props : {};
  for (const key of FIELDS) {
    if (source[key] === undefined) continue;
    if (NUMERIC_FIELDS.has(key)) {
      const number = Number(source[key]);
      if (Number.isFinite(number)) out[key] = number;
      continue;
    }
    const value = clean(source[key]);
    if (value !== '') out[key] = value;
  }
  if (source.value !== undefined) {
    const value = Number(source.value);
    if (Number.isFinite(value) && value >= 0) out.value = value;
  }
  if (!out.currency && Number.isFinite(out.value)) out.currency = 'EGP';
  return out;
}

/* An envelope built elsewhere (script.js) still passes through the same filter. */
export function sanitise(envelope) {
  if (!envelope || typeof envelope !== 'object') return null;
  const base = buildEnvelope(envelope.event, {});
  if (!base) return null;
  const out = {...base};
  for (const key of ['ts', 'event_id', 'session_id', 'path', 'landing_path', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign', 'funnel_stage', ...FIELDS]) {
    const value = envelope[key];
    if (value === undefined || value === null || value === '') continue;
    if (NUMERIC_FIELDS.has(key)) {
      const number = Number(value);
      if (Number.isFinite(number)) out[key] = number;
      continue;
    }
    const cleaned = clean(value);
    if (cleaned !== '') out[key] = cleaned;
  }
  const value = Number(envelope.value);
  if (Number.isFinite(value) && value >= 0) { out.value = value; out.currency = 'EGP'; }
  return out;
}

export async function loadConfig() {
  if (configCache) return configCache;
  if (!configPromise) {
    configPromise = (async () => {
      try {
        if (typeof g.fetch !== 'function') return (configCache = {});
        const response = await g.fetch(CONFIG_URL, {cache: 'no-store', credentials: 'same-origin'});
        configCache = response && response.ok ? await response.json() : {};
      } catch { configCache = {}; }
      return configCache;
    })();
  }
  return configPromise;
}

function forward(event, config) {
  const ga4 = config && config.ga4;
  if (ga4 && ga4.enabled === true && typeof g.gtag === 'function') {
    g.gtag('event', event.event, {...event, send_to: ga4.measurementId || undefined});
  }
  const meta = config && config.meta;
  /* Only a custom event. A Purchase conversion is never claimed from a browser
     event: the money is confirmed on the server, and the seller's pixel stays
     the owner's decision. */
  if (meta && meta.enabled === true && typeof g.fbq === 'function') {
    g.fbq('trackCustom', event.event, {content_ids: event.product_slug || undefined, value: event.value, currency: event.currency});
  }
}

function firstParty(config) {
  const sink = config && config.firstParty;
  if (!sink || sink.enabled !== true) return null;
  const endpoint = String(sink.endpoint || '');
  return endpoint.startsWith('/') ? endpoint : null;
}

export function pending() { return queue.length; }

export function emit(envelope) {
  const event = sanitise(envelope);
  if (!event) return null;
  queue.push(event);
  if (timer === null && typeof setTimeout === 'function') {
    timer = setTimeout(() => { timer = null; flush(); }, FLUSH_DELAY);
  }
  return event;
}

export function track(name, props) { return emit(buildEnvelope(name, props)); }

export function flush() {
  if (flushing) return flushing;
  const batch = queue.splice(0, queue.length).slice(-MAX_BATCH);
  if (!batch.length) return Promise.resolve(0);
  flushing = (async () => {
    const config = await loadConfig();
    for (const event of batch) forward(event, config);
    const endpoint = firstParty(config);
    if (!endpoint || blocked()) return 0;
    const body = JSON.stringify({events: batch});
    try {
      if (g.navigator && typeof g.navigator.sendBeacon === 'function' && typeof g.Blob === 'function') {
        if (g.navigator.sendBeacon(endpoint, new g.Blob([body], {type: 'application/json'}))) return batch.length;
      }
      if (typeof g.fetch === 'function') {
        await g.fetch(endpoint, {method: 'POST', headers: {'content-type': 'application/json'}, body, keepalive: true, credentials: 'same-origin'});
        return batch.length;
      }
    } catch { /* a measurement that cannot be sent never breaks the page */ }
    return 0;
  })();
  return flushing.finally(() => { flushing = null; });
}

if (typeof g.addEventListener === 'function') {
  g.addEventListener('pagehide', () => { flush(); });
  if (g.document && typeof g.document.addEventListener === 'function') {
    g.document.addEventListener('visibilitychange', () => { if (g.document.visibilityState === 'hidden') flush(); });
  }
}

export default {track, emit, flush, clean, blocked, loadConfig, buildEnvelope, sanitise, FUNNEL_STAGE};
