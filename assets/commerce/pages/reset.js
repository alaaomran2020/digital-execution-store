/* The page script for /reset/, in its own file so the page can run under a
   strict Content-Security-Policy: script-src 'self' with no 'unsafe-inline'.
   Behaviour is unchanged from the inline module it replaces. */
import {backendAvailable, STATIC_NOTICE} from '/assets/commerce/commerce.js';
const token = new URL(location.href).searchParams.get('t') || '';
const body = document.getElementById('body');
function message(title, detail, link) {
  body.innerHTML = `<div class="cx-card"><p class="cx-warn">${title}</p><p class="cx-muted">${detail}</p>${link ? `<div class="cx-actions"><a class="ds-btn ds-btn--primary" href="${link}">${link === '/account/' ? 'افتح حسابي' : 'رجوع'}</a></div>` : ''}</div>`;
}
if (!(await backendAvailable())) {
  message('الخدمة مش مفعّلة على الاستضافة دي', STATIC_NOTICE, '/products/');
} else if (!token) {
  message('الرابط ناقص', 'افتح الرابط كامل من الرسالة اللي وصلك من المتجر.', '/account/');
} else {
  body.innerHTML = `<div class="cx-card">
    <form class="cx-form" id="form" novalidate>
      <div><label for="pass">كلمة السر الجديدة (٨ حروف على الأقل، حروف وأرقام)</label><input id="pass" type="password" autocomplete="new-password" required></div>
      <div><label for="pass2">تأكيد كلمة السر</label><input id="pass2" type="password" autocomplete="new-password" required></div>
      <button class="ds-btn ds-btn--primary" type="submit">احفظ كلمة السر</button>
      <p class="cx-warn" id="error" role="alert" hidden></p>
    </form>
    <p class="cx-note">الرابط بيشتغل مرة واحدة. بعد الحفظ كل الأجهزة اللي داخلة على الحساب بتخرج، وتقدر تدخل بكلمة السر الجديدة.</p>
  </div>`;
  document.getElementById('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = document.getElementById('error'); error.hidden = true;
    if (document.getElementById('pass').value !== document.getElementById('pass2').value) {
      error.textContent = 'كلمتين السر مش زي بعض'; error.hidden = false; return;
    }
    try {
      const response = await fetch('/api/auth/reset-complete', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({token, password: document.getElementById('pass').value})});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'مش قادر أحفظ كلمة السر');
      message('تم تغيير كلمة السر', 'تقدر تدخل بكلمة السر الجديدة من صفحة حسابي.', '/account/');
    } catch (err) {
      error.textContent = err.message; error.hidden = false;
    }
  });
}
