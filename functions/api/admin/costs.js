// GET  /api/admin/costs        every month the seller has recorded costs for
// PUT  /api/admin/costs        write one month: {month, adSpend, paymentFees, operatingCosts, cogs, refunds, note}
//
// Why this exists: Net Profit = Revenue − Refunds − Payment Fees − Advertising
// Costs − Operating Costs. The server knows revenue. The other four are facts
// only the seller holds, so they are an input, not a guess. A month with no
// record is reported as unknown by /api/admin/metrics, never as zero.
import {json, fail, adminGate} from '../_lib.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const FIELDS = ['adSpend', 'paymentFees', 'operatingCosts', 'cogs', 'refunds'];
const monthKey = (month) => `costs:${month}`;

async function readMonth(env, month) {
  const raw = await env.ORDERS.get(monthKey(month));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);
  const months = {};
  for (const {name} of (await env.ORDERS.list({prefix: 'costs:'})).keys) {
    const month = name.slice('costs:'.length);
    const record = await readMonth(env, month);
    if (record) months[month] = record;
  }
  return json({months}, 200, {'cache-control': 'no-store'});
}

export async function onRequestPut({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);
  let body;
  try { body = await request.json(); } catch { return fail('invalid json'); }
  const month = String(body?.month || '');
  if (!MONTH.test(month)) return fail('month must look like 2026-12');
  const record = {month, note: String(body?.note || '').slice(0, 200), updatedAt: new Date().toISOString()};
  for (const field of FIELDS) {
    const value = Number(body?.[field]);
    if (!Number.isFinite(value) || value < 0 || value > 1e9) return fail(`${field} must be a number of 0 or more`);
    record[field] = Math.round(value * 100) / 100;
  }
  await env.ORDERS.put(monthKey(month), JSON.stringify(record));
  return json({month, record}, 200, {'cache-control': 'no-store'});
}

export async function onRequestOptions() { return new Response(null, {status: 204}); }
