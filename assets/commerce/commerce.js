/* Digital Execution commerce core.
   One payment-confirmation boundary, one order state machine, and a cart that
   survives a refresh. Everything here runs in the buyer's browser: the store is
   a static site, so the order record lives on the device that created it and the
   seller's copy travels in the WhatsApp handoff. See COMMERCE.md for the limits. */

export const PAYMENT = {
  method: 'Vodafone Cash',
  number: '01011673107',
  whatsapp: '201011673107',
};

export const STATES = ['draft', 'awaiting_payment', 'paid', 'delivered', 'cancelled', 'expired'];

// Only the seller moves an order to paid. Nothing in the buyer's browser may.
const TRANSITIONS = {
  draft: ['awaiting_payment', 'cancelled'],
  awaiting_payment: ['paid', 'cancelled', 'expired'],
  paid: ['delivered'],
  delivered: [],
  cancelled: [],
  expired: [],
};
export const canTransition = (from, to) => Boolean(TRANSITIONS[from]?.includes(to));
export const isTerminal = (state) => (TRANSITIONS[state] || []).length === 0;

export function assertTransition(from, to, actor) {
  if (!STATES.includes(from) || !STATES.includes(to)) throw new Error(`unknown state: ${from} -> ${to}`);
  if (!canTransition(from, to)) throw new Error(`illegal transition: ${from} -> ${to}`);
  if (to === 'paid' && actor !== 'seller') throw new Error('only the seller can mark an order paid');
  return true;
}

/* ---------- money ---------- */
export const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function computeTotals(items) {
  const list = Array.isArray(items) ? items : [];
  const count = list.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const subtotal = round2(list.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0));
  // Every product in this store is digital: no shipping line, no tax line invented.
  return {count, subtotal, total: subtotal, currency: 'EGP'};
}

/* ---------- order reference ---------- */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeReference(now = new Date(), random = Math.random) {
  const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  let tail = '';
  for (let i = 0; i < 4; i += 1) tail += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return `DE-${stamp}-${tail}`;
}

export function createOrder({items, customer, now = new Date(), existingRefs = [], random = Math.random}) {
  const clean = (Array.isArray(items) ? items : []).map((item) => ({
    slug: String(item.slug),
    name: String(item.name),
    price: Number(item.price),
    qty: Math.max(1, Math.min(20, Number(item.qty) || 1)),
  }));
  if (!clean.length) throw new Error('empty order');
  let reference = makeReference(now, random);
  let guard = 0;
  while (existingRefs.includes(reference) && guard < 50) { reference = makeReference(now, random); guard += 1; }
  const totals = computeTotals(clean);
  return {
    schema: 1,
    reference,
    state: 'awaiting_payment',
    createdAt: now.toISOString(),
    items: clean,
    totals,
    customer: {
      name: String(customer?.name || '').trim(),
      phone: String(customer?.phone || '').trim(),
      email: String(customer?.email || '').trim(),
    },
    payment: {method: PAYMENT.method, number: PAYMENT.number, note: reference, confirmedBy: null, confirmedAt: null},
    delivery: {token: null, issuedAt: null, expiresAt: null, revokedAt: null},
    history: [{state: 'draft', at: now.toISOString(), actor: 'buyer'}, {state: 'awaiting_payment', at: now.toISOString(), actor: 'buyer'}],
  };
}

export function transition(order, to, actor, now = new Date()) {
  assertTransition(order.state, to, actor);
  const next = {...order, state: to, history: [...order.history, {state: to, at: now.toISOString(), actor}]};
  if (to === 'paid') next.payment = {...next.payment, confirmedBy: actor, confirmedAt: now.toISOString()};
  return next;
}

/* ---------- delivery tokens ----------
   A link carries the order reference, an expiry and a nonce, signed with a key
   derived from a passphrase only the seller holds. The signature is verified in
   the page, so a forged or edited link fails. It cannot stop someone who has the
   file URL from sharing it: the file is not on the public host. See COMMERCE.md. */
const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const unb64url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function keyFrom(passphrase) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`de-delivery:${passphrase}`));
  return crypto.subtle.importKey('raw', digest, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
}

export async function signDeliveryToken({orderRef, expiresAt, nonce}, passphrase) {
  const payload = b64url(enc.encode(JSON.stringify({orderRef, exp: new Date(expiresAt).toISOString(), nonce})));
  const key = await keyFrom(passphrase);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return `${payload}.${b64url(new Uint8Array(sig))}`;
}

export async function verifyDeliveryToken(token, passphrase, {orderRef, now = new Date(), revoked = false} = {}) {
  if (typeof token !== 'string' || !token.includes('.')) return {ok: false, reason: 'malformed'};
  const [payload, sig] = token.split('.');
  let data;
  try { data = JSON.parse(new TextDecoder().decode(unb64url(payload))); } catch { return {ok: false, reason: 'malformed'}; }
  let valid = false;
  try {
    const key = await keyFrom(passphrase);
    valid = await crypto.subtle.verify('HMAC', key, unb64url(sig), enc.encode(payload));
  } catch { valid = false; }
  if (!valid) return {ok: false, reason: 'bad-signature'};
  if (orderRef && data.orderRef !== orderRef) return {ok: false, reason: 'wrong-order'};
  if (revoked) return {ok: false, reason: 'revoked'};
  if (new Date(data.exp).getTime() <= now.getTime()) return {ok: false, reason: 'expired'};
  return {ok: true, payload: data};
}

/* ---------- storage (browser only) ---------- */
const CART_KEY = 'de:cart:v1';
const ORDERS_KEY = 'de:orders:v1';
const hasStorage = () => typeof localStorage !== 'undefined';

export function loadCart() {
  if (!hasStorage()) return [];
  try { const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); return Array.isArray(raw) ? raw : []; } catch { return []; }
}
export function saveCart(items) { if (hasStorage()) localStorage.setItem(CART_KEY, JSON.stringify(items)); }
export function addToCart(product, qty = 1) {
  const items = loadCart();
  const found = items.find((item) => item.slug === product.slug);
  if (found) found.qty = Math.min(20, found.qty + qty);
  else items.push({slug: product.slug, name: product.name, price: Number(product.price), qty: Math.max(1, Math.min(20, qty))});
  saveCart(items);
  return items;
}
export function setQty(slug, qty) {
  const items = loadCart().map((item) => (item.slug === slug ? {...item, qty: Math.max(1, Math.min(20, Number(qty) || 1))} : item));
  saveCart(items);
  return items;
}
export function removeFromCart(slug) { const items = loadCart().filter((item) => item.slug !== slug); saveCart(items); return items; }
export function clearCart() { saveCart([]); }

export function loadOrders() {
  if (!hasStorage()) return [];
  try { const raw = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]'); return Array.isArray(raw) ? raw : []; } catch { return []; }
}
export function saveOrders(orders) { if (hasStorage()) localStorage.setItem(ORDERS_KEY, JSON.stringify(orders)); }
export function upsertOrder(order) {
  const orders = loadOrders();
  const index = orders.findIndex((item) => item.reference === order.reference);
  if (index >= 0) orders[index] = order; else orders.push(order);
  saveOrders(orders);
  return orders;
}
export function findOrder(reference) { return loadOrders().find((order) => order.reference === reference) || null; }

/* ---------- payment instruction ---------- */
export function paymentInstruction(order) {
  return {
    amount: `${order.totals.total} جنيه`,
    number: PAYMENT.number,
    note: order.reference,
    lines: [
      `حوّل ${order.totals.total} جنيه على فودافون كاش ${PAYMENT.number}.`,
      `اكتب رقم الطلب ${order.reference} في خانة ملاحظة التحويل.`,
      'ابعت صورة التحويل على واتساب، والطلب يتحول لمدفوع بعد تأكيد الاستلام.',
    ],
  };
}

export function whatsappHandoff(order) {
  const lines = [
    `طلب جديد: ${order.reference}`,
    ...order.items.map((item) => `- ${item.name} × ${item.qty} = ${item.price * item.qty} جنيه`),
    `الإجمالي: ${order.totals.total} جنيه`,
    `الاسم: ${order.customer.name}`,
    `الهاتف: ${order.customer.phone}`,
    order.customer.email ? `البريد: ${order.customer.email}` : '',
    `الدفع: ${PAYMENT.method} — ${PAYMENT.number}`,
  ].filter(Boolean);
  return `https://wa.me/${PAYMENT.whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`;
}
