// GET /api/admin/export?format=csv — every order as one CSV file.
// Excel on Windows needs the BOM to read Arabic, and a field with a comma, a
// quote or a newline has to be quoted or the file is silently wrong.
//
// The rows come from the compact row each order keeps in its key metadata, so the
// export costs one page of keys per thousand orders rather than a read per order.
// Product names come from the catalogue; the quantities and the money come from
// the order itself.
import {fail, adminGate, listOrderRows, loadCatalogue} from '../_lib.js';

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

  const {rows, partial} = await listOrderRows(env);
  let catalogue = new Map();
  try { catalogue = await loadCatalogue(env, request); } catch { catalogue = new Map(); }
  const nameOf = (slug) => catalogue.get(slug)?.name || slug;

  rows.sort((a, b) => String(b.c).localeCompare(String(a.c)));

  const header = ['رقم الطلب', 'التاريخ', 'الحالة', 'الاسم', 'الموبايل', 'البريد', 'المنتجات', 'الإجمالي', 'تأكيد الدفع'];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push([
      row.r,
      String(row.c || '').slice(0, 19).replace('T', ' '),
      row.s,
      row.n || '',
      row.ph || '',
      row.e || '',
      (row.i || []).map(([slug, qty]) => `${nameOf(slug)} × ${Number(qty || 0)}`).join(' + '),
      row.t ?? '',
      row.p || '',
    ].map(cell).join(','));
  }
  const body = '\uFEFF' + lines.join('\r\n') + '\r\n';
  return new Response(body, {status: 200, headers: {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`,
    'cache-control': 'no-store',
    'x-orders-partial': partial ? '1' : '0',
  }});
}
