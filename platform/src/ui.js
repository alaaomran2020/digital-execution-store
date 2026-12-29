export const HTML=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Digital Execution — منتجات وأدوات رقمية</title>
<meta name="description" content="متجر منتجات رقمية وأدوات مجانية وموارد عملية من Digital Execution">
<meta property="og:title" content="Digital Execution"><meta property="og:type" content="website">
<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui;background:#0b1020;color:#eef2ff}
header{position:sticky;top:0;background:#0b1020ee;padding:14px 5vw;display:flex;gap:14px;align-items:center;z-index:5}
header b{font-size:20px}nav{display:flex;gap:10px;flex-wrap:wrap}button,.btn{background:#6c5cff;color:#fff;border:0;border-radius:12px;padding:10px 16px;cursor:pointer;text-decoration:none}
.ghost{background:#1b2340}main{padding:24px 5vw;max-width:1200px;margin:auto}
.hero{padding:36px 0}.hero h1{font-size:clamp(28px,5vw,52px);margin:8px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px}
.card{background:#141b33;border:1px solid #26305a;border-radius:18px;padding:18px}
.price{font-size:22px;font-weight:800;color:#8ef0c1}input,select{padding:11px;border-radius:10px;border:1px solid #334;background:#0f1730;color:#fff;width:100%;margin:6px 0}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.muted{color:#aab4d6}section{margin:34px 0}
dialog{background:#141b33;color:#fff;border:1px solid #334;border-radius:18px;max-width:440px;width:92vw}
@media(max-width:600px){header{flex-direction:column;align-items:flex-start}.grid{grid-template-columns:1fr}}</style></head>
<body><header><b>Digital Execution</b><nav>
<button class="ghost" onclick="go('store')">المتجر</button><button class="ghost" onclick="go('tools')">أدوات مجانية</button>
<button class="ghost" onclick="go('resources')">موارد مجانية</button><button class="ghost" onclick="go('account')">حسابي</button>
<button class="ghost" onclick="toggleLang()">EN / عربي</button><button onclick="showCart()">السلة (<span id="cc">0</span>)</button>
</nav></header><main>
<div class="hero"><div class="muted">منتجات رقمية • أدوات مجانية • موارد عملية</div>
<h1 id="h1">اشتغل أسرع بأدوات جاهزة، دون شرح أو تعقيد</h1>
<p class="muted">اختر منتجًا أو جرّب أداة مجانية الآن داخل الموقع.</p>
<div class="row"><input id="q" placeholder="ابحث عن منتج…" oninput="load()" style="max-width:340px">
<select id="cat" onchange="load()" style="max-width:200px"><option value="">كل التصنيفات</option><option>business</option><option>operations</option><option>commerce</option><option>creative</option><option>professional</option></select></div></div>
<section id="store"><h2>المنتجات</h2><div class="grid" id="products">جارٍ التحميل…</div></section>
<section id="tools"><h2>أدوات مجانية</h2><div class="grid" id="toolGrid"></div><div class="card" id="toolBox" style="margin-top:14px">اختر أداة للبدء</div></section>
<section id="resources"><h2>موارد مجانية</h2><div class="grid" id="resGrid"></div></section>
<section id="account"><h2>حسابي</h2><div class="card" id="acct"></div></section>
<section id="adminSec" hidden><h2>لوحة الإدارة</h2><div class="card" id="admin"></div></section>
</main>
<dialog id="dlg"><div id="dlgBody"></div><button class="ghost" onclick="dlg.close()">إغلاق</button></dialog>
<script>
let cart=JSON.parse(localStorage.cart||'[]'),token=localStorage.token||'',lang='ar',data={products:[]};
const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function go(id){document.getElementById(id).scrollIntoView({behavior:'smooth'})}
function toggleLang(){lang=lang=='ar'?'en':'ar';document.documentElement.lang=lang;document.documentElement.dir=lang=='ar'?'rtl':'ltr';
 $('h1').textContent=lang=='ar'?'اشتغل أسرع بأدوات جاهزة، دون شرح أو تعقيد':'Work faster with ready digital tools';}
async function api(p,o={}){const r=await fetch(p,{...o,headers:{'content-type':'application/json',authorization:'Bearer '+token}});const j=await r.json();if(!r.ok)throw new Error(j.error);return j}
async function load(){data=await api('/api/catalog?q='+encodeURIComponent($('q').value)+'&cat='+$('cat').value);
 $('products').innerHTML=data.products.map(p=>'<article class="card"><h3>'+esc(p.name)+'</h3><p class="muted">'+esc(p.desc)+'</p><div class="price">'+p.price+' ج.م</div><div class="row"><button onclick="add(\\''+p.id+'\\')">أضف للسلة</button><a class="btn ghost" href="'+p.url+'">التفاصيل</a></div></article>').join('')||'لا نتائج';
 $('toolGrid').innerHTML=data.tools.map(t=>'<article class="card"><h3>'+esc(t.name)+'</h3><p class="muted">'+esc(t.desc)+'</p><button onclick="tool(\\''+t.kind+'\\')">استخدم مجانًا</button></article>').join('');
 $('resGrid').innerHTML=data.resources.map(r=>'<article class="card"><h3>'+esc(r.name)+'</h3><p class="muted">'+esc(r.desc)+' • '+r.format+'</p><a class="btn" href="/api/resource/'+r.id+'">تنزيل مجاني</a></article>').join('');
 $('cc').textContent=cart.length;renderAcct();fetch('/api/track',{method:'POST',headers:{'content-type':'application/json'},body:'{"type":"pageview"}'});}
function add(id){if(!cart.find(x=>x.id==id))cart.push({id,qty:1});localStorage.cart=JSON.stringify(cart);$('cc').textContent=cart.length;showCart()}
async function showCart(){let h='<h3>سلة المشتريات</h3>';if(!cart.length)h+='<p>السلة فارغة</p>';
 else{const c=await api('/api/cart/price',{method:'POST',body:JSON.stringify({items:cart,coupon:localStorage.coupon||''})}).catch(e=>({error:e.message}));
 h+=c.error?esc(c.error):c.lines.map(l=>'<p>'+esc(l.name)+' — '+l.price+' ج.م</p>').join('')+'<p>خصم: '+c.discount+' | <b>الإجمالي: '+c.total+' ج.م</b></p>';
 h+='<input id="coupon" placeholder="كوبون (WELCOME10)"><button class="ghost" onclick="localStorage.coupon=document.getElementById(\\'coupon\\').value;showCart()">تطبيق</button> <button onclick="checkout()">إتمام الشراء التجريبي</button>';}
 $('dlgBody').innerHTML=h;$('dlg').showModal()}
async function checkout(){if(!token){$('dlg').close();go('account');alert('سجّل دخولك أولًا');return}
 const o=await api('/api/orders',{method:'POST',body:JSON.stringify({items:cart,coupon:localStorage.coupon||''})});
 const paid=await api('/api/pay/sandbox',{method:'POST',body:JSON.stringify({orderId:o.id})});
 cart=[];localStorage.cart='[]';$('dlgBody').innerHTML='<h3>تم الدفع التجريبي ✓</h3><p>فاتورة '+paid.invoice+'</p>'+paid.lines.map(l=>'<button onclick="dl(\\''+l.id+'\\')">تنزيل '+esc(l.name)+'</button>').join(' ');load()}
async function dl(id){const t=await api('/api/download-token',{method:'POST',body:JSON.stringify({productId:id})});location.href=t.url}
function renderAcct(){if(token){api('/api/me').then(m=>{$('acct').innerHTML='<p>'+esc(m.user.email)+' ('+m.user.role+')</p>'+m.orders.map(o=>'<p>'+o.invoice+' — '+o.total+' ج.م — '+o.status+'</p>').join('')+'<button class="ghost" onclick="localStorage.token=\\'\\';token=\\'\\';load()">خروج</button>';
 if(m.user.role=='admin')renderAdmin()}).catch(()=>token='');return}
 $('acct').innerHTML='<input id="email" placeholder="البريد"><input id="pw" type="password" placeholder="كلمة المرور (8+)"><div class="row"><button onclick="auth(\\'/api/login\\')">دخول</button><button class="ghost" onclick="auth(\\'/api/register\\')">حساب جديد</button></div>'}
async function auth(p){try{if(p.endsWith('register'))await api(p,{method:'POST',body:JSON.stringify({email:$('email').value,password:$('pw').value})});
 const r=await api('/api/login',{method:'POST',body:JSON.stringify({email:$('email').value,password:$('pw').value})});
 token=r.token;localStorage.token=token;load()}catch(e){alert(e.message)}}
async function renderAdmin(){const a=await api('/api/admin');$('adminSec').hidden=false;
 $('admin').innerHTML='<p>طلبات '+a.analytics.orders+' | مدفوع '+a.analytics.paid+' | إيراد '+a.analytics.revenue+' ج.م | عملاء '+a.users.length+'</p><h4>إضافة/تعديل منتج</h4><input id="an" placeholder="الاسم"><input id="ap" type="number" placeholder="السعر"><button onclick="addProduct()">حفظ منتج</button>'}
async function addProduct(){const name=$('an').value,id='p-'+Date.now();await api('/api/admin/upsert',{method:'POST',body:JSON.stringify({kind:'products',item:{id,slug:id,name,desc:'',price:+$('ap').value,cat:'business',published:true,url:'/products/'+id+'/',features:[]}})});load()}
function tool(k){const b=$('toolBox');
 if(k=='calculator')b.innerHTML='<h3>حاسبة الربح</h3><input id="a" type="number" placeholder="التكلفة"><input id="c" type="number" placeholder="سعر البيع"><button onclick="out.textContent=\\'الربح: \\'+(c.value-a.value)+\\' | الهامش: \\'+((c.value-a.value)/c.value*100).toFixed(1)+\\'%\\'">احسب</button><p id="out"></p>';
 if(k=='discount')b.innerHTML='<h3>حاسبة الخصم</h3><input id="a" type="number" placeholder="السعر"><input id="c" type="number" placeholder="نسبة الخصم %"><button onclick="out.textContent=\\'بعد الخصم: \\'+(a.value*(1-c.value/100)).toFixed(2)">احسب</button><p id="out"></p>';
 if(k=='text')b.innerHTML='<h3>عداد الكلمات</h3><input id="a" placeholder="اكتب النص" oninput="out.textContent=a.value.trim()?a.value.trim().split(/\\\\s+/).length+\\' كلمة\\':\\'0\\'"><p id="out"></p>';
 if(k=='password')b.innerHTML='<h3>كلمة مرور قوية</h3><button onclick="out.textContent=[...crypto.getRandomValues(new Uint8Array(16))].map(x=>\\'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#\\'[x%58]).join(\\'\\')">توليد</button><p id="out"></p>';}
load();
</script></body></html>`;
