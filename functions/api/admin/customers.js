// GET /api/admin/customers?q=…  — accounts and buyers, never a password field.
// A buyer who ordered without an account still shows up, marked as such, because
// the seller needs the whole picture to answer a WhatsApp message.
//
// Buyers come from the compact row each order keeps in its key metadata, so the
// list costs one page of keys instead of one read per order. Accounts still need
// their own value (the name lives there), and there are few of them.
import {json, fail, adminGate, listOrderRows, listAll} from '../_lib.js';

const ACCOUNT_READ_LIMIT = 900;

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);
  const q = String(new URL(request.url).searchParams.get('q') || '').trim().toLowerCase();

  const accounts = new Map();
  const userKeys = await listAll(env, 'user:');
  for (const {name} of userKeys.slice(0, ACCOUNT_READ_LIMIT)) {
    const raw = await env.ORDERS.get(name);
    if (!raw) continue;
    const user = JSON.parse(raw);
    accounts.set(user.email, {email: user.email, name: user.name || '', createdAt: user.createdAt, hasAccount: true, orders: 0, confirmed: 0, lastOrderAt: null, phone: ''});
  }

  const {rows} = await listOrderRows(env);
  for (const row of rows) {
    const email = String(row.e || '').toLowerCase();
    const key = email || `بدون بريد: ${row.ph || row.r}`;
    const entry = accounts.get(key) || {email: key, name: row.n || '', createdAt: null, hasAccount: false, orders: 0, confirmed: 0, lastOrderAt: null, phone: ''};
    entry.orders += 1;
    if (row.s === 'paid' || row.s === 'delivered') entry.confirmed += Number(row.t || 0);
    if (!entry.lastOrderAt || String(row.c) > entry.lastOrderAt) entry.lastOrderAt = row.c;
    if (row.ph && !entry.phone) entry.phone = row.ph;
    if (row.n && !entry.name) entry.name = row.n;
    accounts.set(key, entry);
  }

  let list = [...accounts.values()];
  if (q) list = list.filter((row) => `${row.email} ${row.name} ${row.phone}`.toLowerCase().includes(q));
  list.sort((a, b) => b.orders - a.orders || a.email.localeCompare(b.email));
  // the phone is the seller's own order data; nothing else about the account leaves
  return json({count: list.length, customers: list.slice(0, 200), truncatedAccounts: userKeys.length > ACCOUNT_READ_LIMIT}, 200, {'cache-control': 'no-store'});
}
