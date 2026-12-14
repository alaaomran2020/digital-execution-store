// GET /api/admin/export?format=csv — every order as one CSV file.
// Excel on Windows needs the BOM to read Arabic, and a field with a comma, a
// quote or a newline has to be quoted or the file is silently wrong.
import {fail} from '../_lib.js';
import {adminGate} from '../_lib.js';

const cell = (value) => {
  const text = String(value ?? '');
  // A leading =, +, - or @ is a spreadsheet formula; prefix it so Excel treats
  // the value as text instead of executing it.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  if (!env.ORDERS) return fail('orders are not configured', 503);

  const orders = [];
  for (const {name} of (await env.ORDERS.list({prefix: 'order:'})).keys) {
    const raw = await env.ORDERS.get(name);
    if (raw) orders.push(JSON.parse(raw));
  }
  orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const header = ['رقم الطلب', 'التاريخ', 'الحالة', 'الاسم', 'الموبايل', 'البريد', 'المنتجات', 'الإجمالي', 'تأكيد الدفع'];
  const lines = [header.join(',')];
  for (const order of orders) {
    lines.push([
      order.reference,
      String(order.createdAt || '').slice(0, 19).replace('T', ' '),
      order.state,
      order.customer?.name || '',
      order.customer?.phone || '',
      order.customer?.email || '',
      (order.items || []).map((item) => `${item.name} × ${item.qty}`).join(' + '),
      order.totals?.total ?? '',
      order.payment?.confirmedAt || '',
    ].map(cell).join(','));
  }
  const body = '\uFEFF' + lines.join('\r\n') + '\r\n';
  return new Response(body, {status: 200, headers: {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`,
    'cache-control': 'no-store',
  }});
}
