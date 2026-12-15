// GET /api/admin/metrics?from=YYYY-MM-DD&to=YYYY-MM-DD
//
// The store's KPI sheet, computed from what the server actually holds. Every
// number here is either counted from real orders or marked unavailable with the
// input it still needs; nothing is estimated and nothing is filled in.
//
// Formulas (the owner's own definitions, Phase 7):
//   Conversion Rate     = Paid Orders ÷ Unique Visitors × 100
//   Average Order Value = Revenue ÷ Paid Orders
//   CAC                 = Acquisition Cost ÷ New Paying Customers
//   Net Profit          = Revenue − Refunds − Payment Fees − Advertising Costs − Operating Costs
//
// Two things this endpoint deliberately does NOT do:
//   - it does not treat a created order as a sale, or a button click as a purchase;
//   - it does not invent traffic. Unique visitors come from the analytics
//     collector, not from the order store, so Conversion Rate stays null until
//     that number exists.
//
// Days are UTC days (an order's createdAt is stored as an ISO timestamp).
import {json, fail, adminGate} from '../_lib.js';

const PAID = new Set(['paid', 'delivered']);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const day = (iso) => String(iso || '').slice(0, 10);
const money = (value, source) => ({value: round2(value), status: 'measured', source});
const missing = (why, needs) => ({value: null, status: 'unavailable', why, needs});

const buyerKey = (order) => {
  const email = String(order?.customer?.email || '').trim().toLowerCase();
  if (email) return `e:${email}`;
  const phone = String(order?.customer?.phone || '').replace(/\D/g, '');
  return phone ? `p:${phone}` : '';
};

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);

  const url = new URL(request.url);
  const today = new Date().toISOString().slice(0, 10);
  const from = url.searchParams.get('from') || `${today.slice(0, 7)}-01`;
  const to = url.searchParams.get('to') || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return fail('bad period: use from=YYYY-MM-DD&to=YYYY-MM-DD with from <= to');
  }

  // One read per order, the same shape /api/admin/summary uses. At roughly 1,000
  // orders a single request reaches the per-invocation KV operation cap; that
  // limit is documented in the P1 report and is not new here.
  const orders = [];
  for (const {name} of (await env.ORDERS.list({prefix: 'order:'})).keys) {
    const raw = await env.ORDERS.get(name);
    if (raw) orders.push(JSON.parse(raw));
  }

  const inPeriod = orders.filter((order) => {
    const when = day(order.createdAt);
    return when >= from && when <= to;
  });

  const byState = {};
  let revenue = 0;
  let paidOrders = 0;
  let deliveredOrders = 0;
  const buyers = new Set();
  for (const order of inPeriod) {
    byState[order.state] = (byState[order.state] || 0) + 1;
    if (!PAID.has(order.state)) continue;
    paidOrders += 1;
    revenue += Number(order.totals?.total || 0);
    if (order.state === 'delivered') deliveredOrders += 1;
    const buyer = buyerKey(order);
    if (buyer) buyers.add(buyer);
  }

  // A new paying customer is one whose first paid order ever falls inside the
  // period. Counting every paid order instead would understate CAC.
  const firstPaid = new Map();
  for (const order of orders) {
    if (!PAID.has(order.state)) continue;
    const buyer = buyerKey(order);
    if (!buyer) continue;
    const when = day(order.createdAt);
    if (!firstPaid.has(buyer) || when < firstPaid.get(buyer)) firstPaid.set(buyer, when);
  }
  let newPayingCustomers = 0;
  for (const when of firstPaid.values()) if (when >= from && when <= to) newPayingCustomers += 1;

  // The seller's own cost inputs, one record per month, written through
  // /api/admin/costs. A month with no record is unknown, never zero.
  const months = [];
  for (let cursor = `${from.slice(0, 7)}-01`; cursor.slice(0, 7) <= to.slice(0, 7);) {
    months.push(cursor.slice(0, 7));
    const [year, index] = cursor.split('-').map(Number);
    cursor = index === 12 ? `${year + 1}-01-01` : `${year}-${String(index + 1).padStart(2, '0')}-01`;
  }
  const costs = {};
  for (const month of months) {
    if (!MONTH.test(month)) continue;
    const raw = await env.ORDERS.get(`costs:${month}`);
    if (!raw) continue;
    try { costs[month] = JSON.parse(raw); } catch { /* a broken record is no record */ }
  }
  const recorded = Object.values(costs);
  const costsPartial = recorded.length !== months.length;
  // A month with no record makes every cost total unknown, not smaller: adding up
  // the months that happen to be filled in would report a profit the store did
  // not make.
  const sum = (field) => (!costsPartial && recorded.length && recorded.every((row) => Number.isFinite(Number(row[field])))
    ? recorded.reduce((total, row) => total + Number(row[field]), 0)
    : null);
  const adSpend = sum('adSpend');
  const paymentFees = sum('paymentFees');
  const operatingCosts = sum('operatingCosts');
  const cogs = sum('cogs');
  const refunds = sum('refunds');

  const aov = paidOrders ? money(revenue / paidOrders, 'revenue ÷ paid orders') : missing('no paid orders in the period', ['a paid order']);
  const orderToPaidRate = inPeriod.length ? money((paidOrders / inPeriod.length) * 100, 'paid orders ÷ orders created × 100') : missing('no orders created in the period', ['an order']);

  const traffic = missing(
    'unique visitors are counted by the analytics collector, not by the order store',
    ['an ANALYTICS binding on /api/track, or the unique-visitor figure from the analytics dashboard for the same period'],
  );

  const cac = adSpend === null || !newPayingCustomers
    ? missing('needs recorded advertising spend for every month in the period and at least one new paying customer', ['costs:YYYY-MM records with adSpend'])
    : money(adSpend / newPayingCustomers, 'recorded ad spend ÷ new paying customers');

  const grossProfit = cogs === null || refunds === null
    ? missing('needs recorded cost of goods and refunds for every month in the period', ['costs:YYYY-MM records with cogs and refunds'])
    : money(revenue - refunds - cogs, 'revenue − refunds − cost of goods');

  const netProfit = [refunds, paymentFees, adSpend, operatingCosts].some((value) => value === null)
    ? missing('needs recorded refunds, payment fees, advertising and operating costs for every month in the period', ['costs:YYYY-MM records with refunds, paymentFees, adSpend and operatingCosts'])
    : money(revenue - refunds - paymentFees - adSpend - operatingCosts, 'revenue − refunds − payment fees − advertising − operating costs');

  return json({
    period: {from, to, days: Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1},
    orders: {
      created: inPeriod.length,
      paid: paidOrders,
      delivered: deliveredOrders,
      byState,
      source: 'orders on the server, counted by state',
    },
    revenue: money(revenue, 'orders in state paid or delivered, totals.total'),
    refunds: refunds === null
      ? missing('refunds are not a state in the order model; the seller records them', ['costs:YYYY-MM records with refunds'])
      : money(refunds, 'seller-recorded refunds'),
    aov,
    orderToPaidRate,
    traffic,
    conversionRate: missing('Conversion Rate = paid orders ÷ unique visitors, and unique visitors are not in this store', ['unique visitors for the period']),
    customers: {payingInPeriod: buyers.size, newPaying: newPayingCustomers, source: 'first paid order per buyer inside the period'},
    adSpend: adSpend === null ? missing('no advertising spend recorded for the period', ['costs:YYYY-MM records with adSpend']) : money(adSpend, 'seller-recorded advertising spend'),
    cac,
    grossProfit,
    netProfit,
    costs: {months: Object.keys(costs).sort(), partial: costsPartial},
    analytics: {collectorConfigured: Boolean(env?.ANALYTICS)},
    generatedAt: new Date().toISOString(),
  }, 200, {'cache-control': 'no-store'});
}

export async function onRequestOptions() { return new Response(null, {status: 204}); }
