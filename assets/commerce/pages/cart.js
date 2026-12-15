/* The page script for /cart/, in its own file so the page can run under a
   strict Content-Security-Policy: script-src 'self' with no 'unsafe-inline'.
   Behaviour is unchanged from the inline module it replaces. */
import {loadCart,setQty,removeFromCart,computeTotals,apiCreateOrder,saveTicket,clearCart,addToCart,backendAvailable,STATIC_NOTICE,PAYMENT} from '/assets/commerce/commerce.js';
// Funnel events for the steps that only exist on this page. Nothing leaves the
// browser unless a sink is switched on in /data/analytics-config.json.
import {track,flush} from '/assets/analytics/measure.js';
// A product page links here as /cart/?add=<slug>, so the buyer never has to
// retype what they picked. The product and its price come from the registry on
// the server; a price in the URL is ignored.
const addSlug=new URL(location.href).searchParams.get('add');
const addQty=Number(new URL(location.href).searchParams.get('qty')||1);
if(addSlug){
  try{
    const list=await (await fetch('/data/products.json',{cache:'no-store'})).json();
    const product=list.find((row)=>row.slug===addSlug&&row.status==='published');
    if(product){addToCart({slug:product.slug,name:product.name,price:product.price},Number.isFinite(addQty)?addQty:1);track('add_to_cart',{product_slug:product.slug,source:'cart',cta_location:'deep_link'});}
    history.replaceState(null,'','/cart/');
  }catch{}
}
const body=document.getElementById('cartBody');
const checkout=document.getElementById('checkoutCard');
let checkoutTracked=false;
const money=(n)=>`${n} جنيه`;
function render(){
  const items=loadCart();
  if(!items.length){
    body.innerHTML='<div class="cx-empty">السلة فاضية. اختار منتج من <a href="/products/">المنتجات</a>.</div>';
    checkout.hidden=true;
    return;
  }
  const totals=computeTotals(items);
  // One checkout_start per page view, not one per re-render: quantity buttons
  // redraw the same card and must not inflate the funnel step.
  if(!checkoutTracked){checkoutTracked=true;track('checkout_view',{source:'cart',items:totals.count,value:totals.total});}
  body.innerHTML=`<div class="cx-card">${items.map((i)=>`<div class="cx-row" data-slug="${i.slug}">
    <div><strong>${i.name}</strong><br><small>${money(i.price)} للنسخة</small></div>
    <div class="cx-qty"><button type="button" data-act="minus" aria-label="تقليل الكمية">−</button><span>${i.qty}</span><button type="button" data-act="plus" aria-label="زيادة الكمية">+</button></div>
    <div><strong>${money(i.price*i.qty)}</strong></div>
    <button type="button" class="ds-btn" data-act="remove">إزالة</button>
  </div>`).join('')}<div class="cx-total"><span>الإجمالي (${totals.count} نسخة)</span><strong>${money(totals.total)}</strong></div></div>`;
  checkout.hidden=false;
  // The amount sits next to the button that commits the order, not only in the
  // card above it: on a phone the total scrolls out of view exactly when the
  // buyer is asked to submit, and "what will I pay?" is where a checkout stops.
  const due=document.getElementById('cxDue');
  const amount=document.getElementById('cxAmount');
  if(due&&amount){amount.textContent=money(totals.total);due.hidden=false;}
  body.querySelectorAll('.cx-row').forEach((row)=>{
    const slug=row.dataset.slug;
    row.querySelector('[data-act="plus"]').onclick=()=>{const cur=loadCart().find((i)=>i.slug===slug);setQty(slug,cur.qty+1);render()};
    row.querySelector('[data-act="minus"]').onclick=()=>{const cur=loadCart().find((i)=>i.slug===slug);setQty(slug,cur.qty-1);render()};
    row.querySelector('[data-act="remove"]').onclick=()=>{removeFromCart(slug);render()};
  });
}
// When the checkout cannot complete, the buyer keeps a way to buy: the same
// WhatsApp route the product pages already use, with the cart in the message.
function offerWhatsApp(error){
  if(document.getElementById('cxWa')) return;
  const names=loadCart().map((item)=>item.name).join(' + ');
  const link=document.createElement('a');
  link.id='cxWa';
  link.className='ds-btn';
  link.href='https://wa.me/'+PAYMENT.whatsapp+'?text='+encodeURIComponent('عايز أطلب: '+(names||'منتج من المتجر'));
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.textContent='اطلب على واتساب';
  link.addEventListener('click',()=>track('product_whatsapp_click',{source:'cart',cta_location:'checkout_error'}));
  error.insertAdjacentElement('afterend',link);
}

document.getElementById('checkoutForm').addEventListener('submit',async(event)=>{
  event.preventDefault();
  const error=document.getElementById('cartError');
  const button=event.target.querySelector('button[type="submit"]');
  const name=document.getElementById('cxName').value.trim();
  const phone=document.getElementById('cxPhone').value.replace(/\s/g,'');
  const email=document.getElementById('cxEmail').value.trim();
  const fail=(message)=>{error.textContent=message;error.hidden=false};
  error.hidden=true;
  if(name.length<3) return fail('اكتب الاسم.');
  if(!/^0?1[0-9]{8,10}$/.test(phone)) return fail('اكتب رقم موبايل صحيح.');
  const items=loadCart().map((i)=>({slug:i.slug,qty:i.qty}));
  if(!items.length) return fail('السلة فاضية.');
  track('checkout_submit',{source:'cart',items:items.length,value:computeTotals(loadCart()).total});
  button.disabled=true;
  button.textContent='جاري تسجيل الطلب…';
  try{
    const created=await apiCreateOrder(items,{name,phone,email});
    saveTicket(created.reference,created.buyerToken);
    track('order_created',{source:'cart',items:items.length,value:computeTotals(loadCart()).total});
    flush();
    clearCart();
    location.href=`/order/?ref=${encodeURIComponent(created.reference)}`;
  }catch(err){
    button.disabled=false;
    button.textContent='أنشئ الطلب واعرض طريقة الدفع';
    // Two things at once, and neither may be dropped: the server's own refusal
    // (its code and message, shown exactly as it came) and this branch's
    // measurement of the failure plus a way out when the checkout cannot finish.
    track('order_create_failed',{source:'cart',error_code:String(err.code||err.status||'')});
    if(err.code){
      fail('الطلب مرفوض: '+err.message);
      // 409: the seller switched the product off. 5xx: the store is down.
      // Either way the buyer keeps a way to buy instead of a dead end.
      if(err.status===409||err.status>=500) offerWhatsApp(error);
      return;
    }
    if(err.status===429) return fail('محاولات كتير في وقت قصير. استنى دقيقة وجرّب تاني.');
    if(err.status===413||err.status===415) return fail('الطلب مش مقبول بالشكل ده. حدّث الصفحة وجرّب تاني.');
    if(!err.status) return fail('مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني.');
    fail('السيرفر مش متاح دلوقتي. جرّب تاني بعد شوية، أو اطلب على واتساب.');
    offerWhatsApp(error);
  }
});
// A static host has no /api: say so instead of showing a checkout that cannot submit.
if (!(await backendAvailable())) {
  const checkout = document.getElementById('checkoutCard');
  if (checkout) {
    checkout.innerHTML = `<p class="cx-warn" role="status">${STATIC_NOTICE}</p><div class="cx-actions"><a class="ds-btn ds-btn--primary" href="/products/">ارجع للمنتجات</a></div>`;
    checkout.hidden = false;
  }
}
render();
