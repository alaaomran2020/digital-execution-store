/* The seller panel's script, in its own file so the page can run under a strict
   Content-Security-Policy: there is no inline script left, so `script-src 'self'`
   needs neither 'unsafe-inline' nor a nonce.

   One rule holds everywhere below: a value that came from outside this page — a
   buyer's name, phone or email, a product name, a stored note, a server error —
   is text. It reaches the page through esc() or textContent, never raw. A buyer
   typing their name into the order form cannot turn it into markup that runs in
   the seller's session. */
import {apiSellerOrders,apiSellerConfirm,apiSellerIssue,apiSellerRevoke,apiSellerCancel,apiSellerUpload,buyerWhatsAppLink,backendAvailable,STATIC_NOTICE} from '/assets/commerce/commerce.js';
const KEY='de:seller-pass';
const gateCard=document.getElementById('gateCard');
const panel=document.getElementById('panel');
const ordersBox=document.getElementById('orders');
const summary=document.getElementById('summary');
const LABELS={awaiting_payment:'بانتظار الدفع',paid:'مدفوع',delivered:'مسلّم',cancelled:'ملغي',expired:'منتهي',draft:'مسودة'};
let secret=sessionStorage.getItem(KEY)||'';
const lastLinks=new Map(); // reference -> {page, direct, expiresAt}, kept for this tab
/* The list arrives one page at a time. `total` is every order on the server, `shown`
   is how many are in front of the seller, and `nextCursor` is how the next page is
   asked for — so a store with a thousand orders costs one page, not a thousand
   requests, and nothing stops at the first thousand. */
const PAGE=50;
let total=0;
let shown=0;
let nextCursor=null;

/* ---------- the one place a value becomes markup ---------- */
const ESCAPES={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=(value)=>String(value===null||value===undefined?'':value).replace(/[&<>"']/g,(ch)=>ESCAPES[ch]);
const num=(value)=>{const n=Number(value);return Number.isFinite(n)?String(n):'0';};
const money=(n)=>`${num(n)} جنيه`;
const when=(iso)=>{ try{ return iso?new Date(iso).toLocaleString('ar-EG'):''; }catch{ return ''; } };
const size=(bytes)=>{ const n=Number(bytes)||0; return !n?'0 بايت':(n<1024?`${n} بايت`:`${Math.round(n/1024)} كيلوبايت`); };
/* A link is only ever followed when it points at this site: a stored value cannot
   become a redirect to somewhere else. */
const sameOriginUrl=(value)=>{ try{ const url=new URL(String(value),location.origin); return url.origin===location.origin?url.href:''; }catch{ return ''; } };

function say(message){
  const box=document.getElementById('gateError');
  box.textContent=message;
  box.hidden=!message;
}

async function loadSummary(){
  const cards=document.getElementById('summaryCards');
  const report=document.getElementById('productReport');
  try{
    const response=await fetch('/api/admin/summary',{headers:{'x-seller-passphrase':secret},cache:'no-store'});
    const s=await response.json();
    if(!response.ok) throw new Error(s.error||'summary failed');
    const stateRows=Object.entries(s.orders.byState).map(([k,v])=>`${LABELS[k]||k}: ${num(v)}`).join(' · ')||'مفيش طلبات';
    cards.innerHTML=[
      ['إجمالي الطلبات',s.orders.total],
      ['مؤكد الدفع',`${num(s.orders.confirmedRevenue)} جنيه`],
      ['بانتظار الدفع',`${num(s.orders.pendingRevenue)} جنيه`],
      ['حسابات العملاء',s.accounts],
      ['مشترين مختلفين',s.buyers],
      ['طلبات استرجاع معلقة',s.pendingResets],
    ].map(([label,value])=>`<div class="cx-card" style="margin:0"><small>${esc(label)}</small><h3 style="margin:6px 0 0">${esc(value)}</h3></div>`).join('');
    report.innerHTML=s.products.length?`<div class="cx-card"><h3 style="margin:0 0 8px">حسب المنتج</h3>${s.products.map((p)=>`<div style="border-top:1px solid #e5e7eb;padding:8px 0"><strong>${esc(p.name)}</strong><br><small>طلبات: ${num(p.orders)} · نسخ: ${num(p.qty)} · مبيعات مؤكدة: ${num(p.confirmed)} جنيه · تحميلات: ${num(p.downloads)}</small></div>`).join('')}<p class="cx-muted" style="margin:8px 0 0">${esc(stateRows)}</p></div>`:'';
  }catch(error){
    cards.innerHTML='';
    report.innerHTML=`<p class="cx-warn">مش قادر أجيب الأرقام: ${esc(error.message)}</p>`;
  }
}

async function load(){
  try{
    const data=await apiSellerOrders(secret);
    loadSummary();
    loadProducts();
    loadCustomers();
    gateCard.hidden=true;
    panel.hidden=false;
    total=Number(data.count||0);
    shown=(data.orders||[]).length;
    nextCursor=data.nextCursor||null;
    summary.textContent=`${num(total)} طلب على السيرفر.`;
    for(const order of data.orders){
      if(order.delivery?.token){
        const origin=location.origin;
        lastLinks.set(order.reference,{
          page:`${origin}/delivery/?ref=${encodeURIComponent(order.reference)}&t=${encodeURIComponent(order.delivery.token)}`,
          direct:`${origin}/api/download?ref=${encodeURIComponent(order.reference)}&t=${encodeURIComponent(order.delivery.token)}`,
          expiresAt:order.delivery.expiresAt,
        });
      }
    }
    ordersBox.innerHTML=data.orders.length?data.orders.map(card).join(''):'<p class="cx-muted">مفيش طلبات لسه.</p>';
    wire(ordersBox);
    bind();
    updateMore();
  }catch(err){
    if(err.status===401||err.status===503){
      sessionStorage.removeItem(KEY); secret=''; panel.hidden=true; gateCard.hidden=false;
      say(err.status===503 ? 'السيرفر مش مظبط كلمة سر المتجر.' : 'كلمة السر غلط.');
    } else say('تعذر تحميل الطلبات: '+err.message);
  }
}

/* The next page: the same cards, appended, with the same wiring. */
async function loadMore(){
  if(!nextCursor) return;
  const more=document.getElementById('moreOrders');
  more.disabled=true;
  more.textContent='بجاري التحميل…';
  try{
    const data=await apiSellerOrders(secret,{limit:PAGE,cursor:nextCursor});
    nextCursor=data.nextCursor||null;
    total=Number(data.count||total);
    shown+=data.orders.length;
    for(const order of data.orders){
      if(order.delivery?.token){
        lastLinks.set(order.reference,{
          page:`${location.origin}/delivery/?ref=${encodeURIComponent(order.reference)}&t=${encodeURIComponent(order.delivery.token)}`,
          direct:`${location.origin}/api/download?ref=${encodeURIComponent(order.reference)}&t=${encodeURIComponent(order.delivery.token)}`,
          expiresAt:order.delivery.expiresAt,
        });
      }
    }
    const holder=document.createElement('div');
    holder.innerHTML=data.orders.map(card).join('');
    while(holder.firstChild) ordersBox.append(holder.firstChild);
    wire(ordersBox);
    bind();
    updateMore();
  }catch(error){
    more.textContent='تعذر التحميل — جرّب تاني';
    more.disabled=false;
    return;
  }
  more.disabled=false;
}

function updateMore(){
  const more=document.getElementById('moreOrders');
  if(!more) return;
  more.hidden=!nextCursor;
  if(nextCursor) more.textContent=`حمّل المزيد (${num(Math.max(0,total-shown))} باقي)`;
}

function card(o){
  const paid=o.state==='paid'||o.state==='delivered';
  const link=lastLinks.get(o.reference);
  const wa=link?buyerWhatsAppLink(o,link):'';
  const file=o.file||null;
  const ref=esc(o.reference);
  const items=(o.items||[]).map((i)=>`<small>${esc(i.name)} × ${num(i.qty)}</small>`).join('<br>');
  const fileLine=file?(file.ready?`الملف مرفوع (${size(file.size||0)})`:'الملف مش مرفوع لسه'):'بجاري فحص الملف…';
  const linkBlock=link?`${wa?`<a class="ds-btn ds-btn--primary" dir="rtl" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">ابعت الطلب على واتساب</a> · `:''}<a dir="ltr" data-link="${esc(link.page)}">افتح صفحة التحميل</a> · <button class="ds-btn" type="button" data-copy="${esc(link.page)}">انسخ رابط التحميل</button><br><small>صالح لحد ${esc(when(link.expiresAt))} · <a dir="ltr" data-link="${esc(link.direct)}">تحميل مباشر</a></small>`:'';
  return `<div class="cx-card" data-ref="${ref}">
    <div class="cx-row"><div><small>رقم الطلب</small><br><strong dir="ltr">${ref}</strong><br><small>${esc(when(o.createdAt))}</small></div><span class="cx-state" data-state="${esc(o.state)}">${esc(LABELS[o.state]||o.state)}</span></div>
    <div class="cx-row"><div><strong>${esc(o.customer?.name)}</strong><br><small dir="ltr">${esc(o.customer?.phone)}${o.customer?.email?' · '+esc(o.customer.email):''}</small></div><strong>${money(o.totals?.total)}</strong></div>
    <div class="cx-row"><div>${items}</div></div>
    <div class="cx-actions">
      <button class="ds-btn ds-btn--primary" data-act="confirm" ${paid?'disabled':''}>تأكيد استلام الدفع</button>
      <label class="ds-btn" style="cursor:pointer">اختار ملف الطلب<input type="file" data-file hidden></label>
      <button class="ds-btn" data-act="upload">ارفع الملف</button>
      <button class="ds-btn" data-act="issue" ${paid?'':'disabled'}>إصدار رابط جديد</button>
      <button class="ds-btn" data-act="revoke" ${o.delivery?.token?'':'disabled'}>إلغاء الرابط</button>
      <button class="ds-btn" data-act="cancel" ${o.state==='cancelled'?'disabled':''}>إلغاء الطلب</button>
    </div>
    <p class="cx-muted" data-file-state>${esc(fileLine)}</p>
    <div class="cx-muted" data-out style="overflow-wrap:anywhere">${linkBlock}</div>
  </div>`;
}

function wire(root){
  root.querySelectorAll('[data-link]').forEach((a)=>{
    const href=sameOriginUrl(a.dataset.link);
    if(href) a.href=href; else a.removeAttribute('href');
  });
}

function bind(){
  ordersBox.querySelectorAll('.cx-card[data-ref]').forEach((el)=>{
    if(el.dataset.bound==='1') return;
    el.dataset.bound='1';
    const ref=el.dataset.ref;
    const out=el.querySelector('[data-out]');
    const fileState=el.querySelector('[data-file-state]');
    const input=el.querySelector('[data-file]');
    const run=async(act,fn)=>{
      out.textContent='جاري التنفيذ…';
      try{
        const res=await fn();
        if(act==='confirm'&&res.download){ lastLinks.set(ref,{page:res.download.page,direct:res.download.link,expiresAt:res.download.expiresAt}); }
        if(act==='issue'&&res.download){ lastLinks.set(ref,{page:res.download.page,direct:res.download.link,expiresAt:res.download.expiresAt}); }
        if(act==='revoke') lastLinks.delete(ref);
        if(act==='cancel') lastLinks.delete(ref);
        if(act==='confirm'&&res.warning) out.textContent='اتأكد الدفع، بس الرابط مش اتعمل: '+res.warning;
        else if(act==='confirm'&&res.alreadyConfirmed) out.textContent='الطلب كان متأكد بالفعل — نفس النتيجة، ومفيش تغيير.';
        setTimeout(load,400);
      }catch(err){ out.textContent='مرفوض: '+err.message; }
    };
    el.querySelector('[data-act="confirm"]').onclick=()=>run('confirm',()=>apiSellerConfirm(secret,ref));
    el.querySelector('[data-act="issue"]').onclick=()=>run('issue',()=>apiSellerIssue(secret,ref,72));
    el.querySelector('[data-act="revoke"]').onclick=()=>run('revoke',()=>apiSellerRevoke(secret,ref));
    const cancelBtn=el.querySelector('[data-act="cancel"]');
    if(cancelBtn) cancelBtn.onclick=()=>{
      if(!window.confirm('تلغي الطلب ده؟ الرابط بيتوقف والعدّادات بترجع.')) return;
      run('cancel',()=>apiSellerCancel(secret,ref));
    };
    el.querySelector('[data-act="upload"]').onclick=async()=>{
      const file=input.files&&input.files[0];
      if(!file){ fileState.textContent='اختار ملف الأول.'; return; }
      fileState.textContent='جاري الرفع…';
      try{
        const res=await apiSellerUpload(secret,ref,file);
        fileState.textContent=res.ready?`الملف مرفوع (${size(res.size||0)})`:'الرفع خلص بس الملف مش ظاهر.';
        setTimeout(load,400);
      }catch(err){ fileState.textContent='الرفع فشل: '+err.message; }
    };
    out.addEventListener('click',async(event)=>{
      const copy=event.target.closest('[data-copy]');
      if(!copy) return;
      try{ await navigator.clipboard.writeText(copy.dataset.copy); copy.textContent='اتنسخ ✓'; }
      catch{ copy.textContent='انسخه باليد من الرابط'; }
    });
  });
}

document.getElementById('gateForm').addEventListener('submit',(event)=>{
  event.preventDefault();
  const value=document.getElementById('pass').value;
  if(value.length<6) return say('اكتب كلمة السر كاملة.');
  secret=value;
  sessionStorage.setItem(KEY,secret);
  document.getElementById('pass').value='';
  say('');
  load();
});
document.getElementById('reload').onclick=()=>load();
document.getElementById('moreOrders').onclick=loadMore;

// The handler above is attached; only now does the button accept a tap. Until this
// line the button is disabled and the form refuses a native submit, so a tap during
// module load cannot reload the page and swallow the first attempt.
document.getElementById('gateSubmit').disabled=false;

// No backend on this host: the panel cannot do anything, so say it plainly. This is
// not awaited at the top level any more: nothing that the first tap needs may wait
// on a network call.
backendAvailable().then((ok)=>{
  if(ok) return;
  const card=document.getElementById('gateCard');
  if(card) card.innerHTML = `<p class="cx-warn" role="status">${esc(STATIC_NOTICE)}</p>`;
}).catch(()=>{});

async function loadProducts(){
  const box=document.getElementById('productRows');
  try{
    const response=await fetch('/api/admin/products',{headers:{'x-seller-passphrase':secret},cache:'no-store'});
    const data=await response.json();
    if(!response.ok) throw new Error(data.error||'products failed');
    box.innerHTML=data.products.map((p)=>`<div data-slug="${esc(p.slug)}" style="border-top:1px solid #e5e7eb;padding:10px 0">
      <strong>${esc(p.name)}</strong> — ${num(p.price)} جنيه<br>
      <small>الملف: ${p.file.ready?`جاهز (${esc(size(p.file.size))})`:'مش مرفوع'} · طلبات: ${num(p.orders)} · مؤكد: ${num(p.confirmedOrders)} · مبيعات مؤكدة: ${num(p.confirmedRevenue)} جنيه · تحميلات: ${num(p.downloads)}</small><br>
      <button class="ds-btn" type="button" data-toggle="${esc(p.slug)}" data-available="${p.available?'true':'false'}">${p.available?'وقّف الطلب':'رجّع الطلب'}</button>
      ${p.available?'':`<span class="cx-warn" style="margin-inline-start:8px">موقوف${p.offReason?': '+esc(p.offReason):''}</span>`}
    </div>`).join('');
    box.querySelectorAll('[data-toggle]').forEach((button)=>{
      button.onclick=async()=>{
        const slug=button.dataset.toggle;
        const available=button.dataset.available!=='true';
        const response=await fetch('/api/admin/products',{method:'PUT',headers:{'content-type':'application/json','x-seller-passphrase':secret},body:JSON.stringify({slug,available,note:available?'':'مراجعة'})});
        if(!response.ok){const body=await response.json().catch(()=>({}));alert(body.error||'مش قادر أغيّر الحالة');}
        loadProducts();
      };
    });
  }catch(error){ box.innerHTML=`<p class="cx-warn">مش قادر أجيب المنتجات: ${esc(error.message)}</p>`; }
}

async function loadCustomers(query=''){
  const box=document.getElementById('customerRows');
  try{
    const response=await fetch('/api/admin/customers'+(query?`?q=${encodeURIComponent(query)}`:''),{headers:{'x-seller-passphrase':secret},cache:'no-store'});
    const data=await response.json();
    if(!response.ok) throw new Error(data.error||'customers failed');
    box.innerHTML=data.customers.length?data.customers.map((c)=>`<div style="border-top:1px solid #e5e7eb;padding:8px 0"><strong>${esc(c.name)||'بدون اسم'}</strong>${c.hasAccount?' · حساب':''}<br><small dir="ltr">${esc(c.email)}</small><br><small>طلبات: ${num(c.orders)} · مؤكد: ${num(c.confirmed)} جنيه${c.phone?' · '+esc(c.phone):''}</small></div>`).join(''):'<p class="cx-muted">مفيش عملاء مطابقين.</p>';
  }catch(error){ box.innerHTML=`<p class="cx-warn">مش قادر أجيب العملاء: ${esc(error.message)}</p>`; }
}

document.getElementById('customerSearch').onclick=()=>loadCustomers(document.getElementById('customerQuery').value.trim());
document.getElementById('customerQuery').addEventListener('keydown',(event)=>{ if(event.key==='Enter'){ event.preventDefault(); loadCustomers(event.target.value.trim()); }});
document.getElementById('exportBtn').onclick=async()=>{
  const out=document.getElementById('exportOut');
  out.hidden=false; out.textContent='بنجهّز الملف…';
  try{
    const response=await fetch('/api/admin/export',{headers:{'x-seller-passphrase':secret}});
    if(!response.ok){const body=await response.json().catch(()=>({}));throw new Error(body.error||'export failed');}
    const blob=await response.blob();
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=`orders-${new Date().toISOString().slice(0,10)}.csv`;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    out.textContent='اتنزّل.';
  }catch(error){ out.textContent='مش قادر أصدّر: '+error.message; }
};

document.getElementById('resetForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const out = document.getElementById('resetOut');
  out.hidden = true;
  const email = document.getElementById('resetEmail').value.trim();
  try {
    const response = await fetch('/api/admin/resets', {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': secret}, body: JSON.stringify({email})});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'مش قادر أطلع الرابط');
    const full = location.origin + body.link;
    // Built as nodes, not as HTML: the link is data even though it comes from us.
    out.textContent = `رابط صالح لحد ${when(body.expiresAt)}:`;
    const code = document.createElement('code');
    code.dir = 'ltr';
    code.style.wordBreak = 'break-all';
    code.textContent = full;
    const open = document.createElement('a');
    open.className = 'ds-btn';
    open.href = sameOriginUrl(full) || '#';
    open.target = '_blank';
    open.rel = 'noopener';
    open.textContent = 'افتح الرابط';
    out.append(document.createElement('br'), code, document.createElement('br'), open);
    out.hidden = false;
  } catch (error) {
    out.textContent = error.message;
    out.hidden = false;
  }
});
if(secret) load(); else gateCard.hidden=false;
