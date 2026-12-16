/* The page script for /account/, in its own file so the page can run under a
   strict Content-Security-Policy: script-src 'self' with no 'unsafe-inline'.
   Behaviour is unchanged from the inline module it replaces. */
import {backendAvailable, STATIC_NOTICE} from '/assets/commerce/commerce.js';
const $ = (id) => document.getElementById(id);
const show = (el, on) => { el.hidden = !on; };
const fail = (el, message) => { el.textContent = message; el.hidden = false; };
const money = (n) => `${Number(n || 0)} جنيه`;
const stateText = {awaiting_payment: 'بانتظار تأكيد الدفع', paid: 'مدفوع', delivered: 'تم التسليم', cancelled: 'ملغي', refunded: 'مسترد'};

async function api(path, options = {}) {
  const response = await fetch(path, {credentials: 'same-origin', headers: {'content-type': 'application/json', ...(options.headers || {})}, ...options});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'request failed'), {status: response.status, body});
  return body;
}

function renderOrders(orders) {
  const body = $('ordersBody');
  if (!orders.length) {
    body.innerHTML = '<div class="cx-empty">مفيش طلبات على الحساب ده لسه. <a href="/products/">اختار منتج</a> وهيتسجل هنا أول ما تشتري.</div>';
    return;
  }
  body.innerHTML = orders.map((order) => `<div class="cx-card" data-ref="${order.reference}">
    <div class="cx-row"><div><small>رقم الطلب</small><br><strong dir="ltr">${order.reference}</strong></div><span class="cx-state" data-state="${order.state}">${stateText[order.state] || order.state}</span></div>
    <div class="cx-row"><div>${order.items.map((i) => `${i.name} × ${i.qty}`).join('<br>')}</div><strong>${money(order.total)}</strong></div>
    ${order.downloadLink ? `<div class="cx-actions"><a class="ds-btn ds-btn--primary" href="${order.downloadLink}">حمّل الملفات</a></div>` : `<p class="cx-muted">${order.linkWithdrawn ? 'رابط التحميل اتسحب. كلّم المتجر على واتساب برقم الطلب لو محتاجه تاني.' : order.paid ? 'الملفات بتتجهز، جرّب تحديث الصفحة بعد شوية.' : 'التحميل بيظهر أول ما المتجر يأكد استلام التحويل.'}</p>`}
  </div>`).join('');
}

async function refresh() {
  try {
    const me = await api('/api/auth/me');
    show($('signedOut'), false);
    show($('signedIn'), true);
    $('whoEmail').textContent = me.user.email;
    renderOrders(me.orders || []);
  } catch {
    show($('signedOut'), true);
    show($('signedIn'), false);
  }
}

$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('loginError'); error.hidden = true;
  try {
    await api('/api/auth/login', {method: 'POST', body: JSON.stringify({email: $('loginEmail').value.trim(), password: $('loginPassword').value})});
    await refresh();
  } catch (err) { fail(error, err.message); }
});

$('registerForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('registerError'); error.hidden = true;
  try {
    await api('/api/auth/register', {method: 'POST', body: JSON.stringify({email: $('regEmail').value.trim(), password: $('regPassword').value, name: $('regName').value.trim()})});
    await refresh();
  } catch (err) { fail(error, err.message); }
});

$('logoutBtn').addEventListener('click', async () => {
  await api('/api/auth/logout', {method: 'POST'}).catch(() => {});
  await refresh();
});

$('showReset').addEventListener('click', (event) => { event.preventDefault(); show($('resetCard'), true); $('resetEmail').value = $('loginEmail').value.trim(); });

$('resetForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('resetError'); const note = $('resetNote');
  error.hidden = true; note.hidden = true;
  try {
    const result = await api('/api/auth/reset-request', {method: 'POST', body: JSON.stringify({email: $('resetEmail').value.trim()})});
    note.textContent = result.message;
    note.hidden = false;
  } catch (err) { fail(error, err.message); }
});

if (!(await backendAvailable())) {
  document.getElementById('signedOut').innerHTML = `<div class="cx-card"><p class="cx-warn" role="status">${STATIC_NOTICE}</p><div class="cx-actions"><a class="ds-btn ds-btn--primary" href="/products/">ارجع للمنتجات</a></div></div>`;
} else {
  refresh();
}
