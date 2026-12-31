/* Digital Execution commerce client.
   The order itself lives on the server (Cloudflare Pages Functions in /functions).
   This module holds what a browser needs: the state machine for display, money
   maths for the cart preview, the cart on this device, and thin API calls. It
   never mints a delivery link and never marks an order paid — the server owns
   both, and refuses any call that lacks the seller's passphrase. See COMMERCE.md. */

export const PAYMENT = {
  method: 'Vodafone Cash',
  number: '01011673107',
  whatsapp: '201011673107',
};

export const STATES = ['draft', 'awaiting_payment', 'paid', 'delivered', 'cancelled', 'expired'];

// Only the seller moves an order to paid. The server enforces this; this copy is
// for rendering and for the tests.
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

export function transition(order, to, actor, now = new Date()) {
  assertTransition(order.state, to, actor);
  const next = {...order, state: to, history: [...(order.history || []), {state: to, at: now.toISOString(), actor}]};
  if (to === 'paid') next.payment = {...next.payment, confirmedBy: actor, confirmedAt: now.toISOString()};
  return next;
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

/* ---------- order reference (display only; the server issues the real one) ---------- */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeReference(now = new Date(), random = Math.random) {
  const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  let tail = '';
  for (let i = 0; i < 4; i += 1) tail += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return `DE-${stamp}-${tail}`;
}

/* ---------- storage on this device ---------- */
const CART_KEY = 'de:cart:v1';
const TICKETS_KEY = 'de:tickets:v1'; // reference -> buyer token, for orders placed on this device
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

export function loadTickets() {
  if (!hasStorage()) return {};
  try { const raw = JSON.parse(localStorage.getItem(TICKETS_KEY) || '{}'); return raw && typeof raw === 'object' ? raw : {}; } catch { return {}; }
}
export function saveTicket(reference, buyerToken) {
  if (!hasStorage()) return;
  const tickets = loadTickets();
  tickets[reference] = buyerToken;
  localStorage.setItem(TICKETS_KEY, JSON.stringify(tickets));
}
export function ticketFor(reference) { return loadTickets()[reference] || ''; }

/* ---------- is there a backend on this host? ----------
   The same pages ship to two hosts: GitHub Pages serves files and nothing else,
   Cloudflare Pages also runs functions/. A missing route answers 404 on the
   static host, while the function answers 400/405 when it is there. Every page
   asks this once and explains itself instead of showing a form that cannot work. */
export async function backendAvailable() {
  try {
    // /api/auth/me answers 401 when the function exists and 404 when the host
    // only serves files, so the two hosts cannot be confused.
    const response = await fetch('/api/auth/me', {method: 'GET', cache: 'no-store'});
    return response.status !== 404;
  } catch {
    return false;
  }
}

export const STATIC_NOTICE = 'الخدمة دي محتاجة سيرفر، والنسخة اللي بتتفرج عليها ثابتة. تقدر تطلب على واتساب من صفحة المنتج، والطلب والحساب بيشتغلوا أول ما المتجر يشتغل بالسيرفر.';

/* ---------- API ---------- */
async function call(path, {method = 'GET', body, passphrase} = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (passphrase) headers['x-seller-passphrase'] = passphrase;
  const response = await fetch(path, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) {
    const error = new Error((data && data.error) || `HTTP ${response.status}`);
    error.status = response.status;
    error.code = data && data.error;
    throw error;
  }
  return data;
}

export const apiCreateOrder = (items, customer) => call('/api/orders', {method: 'POST', body: {items, customer}});
export const apiGetOrder = (reference, buyerToken) => call(`/api/orders?ref=${encodeURIComponent(reference)}&token=${encodeURIComponent(buyerToken)}`);
export const apiSellerOrders = (passphrase, {limit, cursor} = {}) => {
  const query = new URLSearchParams();
  if (limit) query.set('limit', String(limit));
  if (cursor) query.set('cursor', String(cursor));
  return call('/api/admin/orders' + (query.toString() ? `?${query}` : ''), {passphrase});
};
export const apiSellerConfirm = (passphrase, reference) => call('/api/admin/confirm', {method: 'POST', body: {reference}, passphrase});
export const apiSellerIssue = (passphrase, reference, hours = 72) => call('/api/admin/delivery', {method: 'POST', body: {reference, hours}, passphrase});
export const apiSellerRevoke = (passphrase, reference) => call('/api/admin/delivery', {method: 'DELETE', body: {reference}, passphrase});
export const apiSellerCancel = (passphrase, reference, downloads) => call('/api/admin/cancel', {method: 'POST', body: downloads === undefined ? {reference} : {reference, downloads}, passphrase});
export async function apiSellerUpload(passphrase, reference, file) {
  const response = await fetch(`/api/admin/upload?ref=${encodeURIComponent(reference)}`, {
    method: 'PUT',
    headers: {'x-seller-passphrase': passphrase, 'content-type': file.type || 'application/zip'},
    body: file,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error((data && data.error) || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}
export const apiSellerFile = (passphrase, reference) => call(`/api/admin/upload?ref=${encodeURIComponent(reference)}`, {passphrase});
export const apiSellerLibrary = (passphrase) => call('/api/admin/library', {passphrase});
export async function apiSellerUploadProduct(passphrase, slug, file) {
  const response = await fetch(`/api/admin/upload?slug=${encodeURIComponent(slug)}`, {
    method: 'PUT',
    headers: {'x-seller-passphrase': passphrase, 'content-type': file.type || 'application/zip'},
    body: file,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error((data && data.error) || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}
export const apiCheckLink = (reference, token) => call(`/api/download?ref=${encodeURIComponent(reference)}&t=${encodeURIComponent(token)}&check=1`);

/* ---------- talking to the buyer on WhatsApp (the seller presses send) ----------
   The link opens the seller's own WhatsApp with the message ready. Nothing is
   sent from here, and nothing is sent from any other number. */
export function buyerWhatsAppNumber(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '').replace(/^00/, '');
  if (!digits) return '';
  if (digits.startsWith('20')) return digits.length >= 12 ? digits : '';
  if (digits.startsWith('0')) return digits.length >= 10 ? `20${digits.slice(1)}` : '';
  return digits.length >= 10 ? digits : '';
}

export function deliveryMessage(order, link) {
  const products = order.items.map((item) => item.name).join(' + ');
  const expiry = link?.expiresAt ? new Date(link.expiresAt).toLocaleString('ar-EG') : '';
  return [
    'أهلاً ' + order.customer.name + '،',
    `تم تأكيد دفع طلبك ${order.reference}.`,
    `المنتج: ${products}`,
    `رابط التحميل: ${link?.page || link?.link || ''}`,
    expiry ? `الرابط صالح لحد ${expiry}.` : '',
    'لو الرابط وقف، ابعتلي هنا وأبعته تاني.',
    'Digital Execution',
  ].filter(Boolean).join('\n');
}

export function buyerWhatsAppLink(order, link) {
  const number = buyerWhatsAppNumber(order.customer.phone);
  if (!number) return '';
  return `https://wa.me/${number}?text=${encodeURIComponent(deliveryMessage(order, link))}`;
}

/* ---------- payment instruction ---------- */
export function paymentInstruction(order) {
  return {
    amount: `${order.totals.total} جنيه`,
    number: PAYMENT.number,
    note: order.reference,
    lines: [
      `حوّل مبلغ ${order.totals.total} جنيهًا إلى رقم فودافون كاش: ${PAYMENT.number}`,
      `اكتب رقم الطلب ${order.reference} في خانة ملاحظة التحويل.`,
      'بعد التحويل، ابعت لنا على واتساب: صورة أو رقم عملية التحويل + رقم الموبايل اللي حوّلت منه + اسم المنتج.',
      'هنأكد استلام المبلغ من سجل المحفظة، وبعدها يوصلك المنتج مباشرة على نفس المحادثة.',
      'مهم: التسليم بيتم بعد تأكيد وصول المبلغ فعليًا في المحفظة، مش بصورة التحويل لوحدها.',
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
