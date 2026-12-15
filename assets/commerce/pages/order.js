/* The page script for /order/, in its own file so the page can run under a
   strict Content-Security-Policy: script-src 'self' with no 'unsafe-inline'.
   Behaviour is unchanged from the inline module it replaces. */
import {apiGetOrder,ticketFor,paymentInstruction,whatsappHandoff,STATES} from '/assets/commerce/commerce.js';
// Funnel events for the steps after the order exists. Nothing leaves the browser
// unless a sink is switched on in /data/analytics-config.json.
import {track} from '/assets/analytics/measure.js';
const LABELS={draft:'مسودة',awaiting_payment:'بانتظار الدفع',paid:'مدفوع — الرابط جاهز',delivered:'تم التسليم',cancelled:'ملغي',expired:'منتهي'};
const body=document.getElementById('orderBody');
const money=(n)=>`${n} جنيه`;
const when=(iso)=>{ try{ return new Date(iso).toLocaleString('ar-EG'); }catch{ return ''; } };
const size=(bytes)=>!bytes?'':(bytes<1024?`${bytes} بايت`:`${Math.round(bytes/1024)} كيلوبايت`);
const params=new URLSearchParams(location.search);
const ref=params.get('ref')||'';
const token=params.get('token')||ticketFor(ref);
let timer=null;
// The page refreshes itself every 15 seconds while the seller has not confirmed
// yet; each state is counted once so the funnel does not grow on every refresh.
const seenStates=new Set();
const FLOW=['draft','awaiting_payment','paid','delivered'];
// the store's own WhatsApp line, the same number the order pages already use
const STORE_WHATSAPP='201011673107';

function notice(title,detail){
  body.innerHTML=`<div class="cx-card"><p class="cx-warn">${title}</p><p class="cx-muted">${detail||''}</p><p><a class="ds-btn" href="/cart/">ارجع للسلة</a></p></div>`;
}

function render(order){
  const pay=paymentInstruction(order);
  const paid=order.state==='paid'||order.state==='delivered';
  /* Only an order still waiting for money may show how to pay. A cancelled or
     expired order shows no amount, no number and no payment button. The cards are
     built as plain strings here, never as a template inside the template below. */
  const closed=order.state==='cancelled'||order.state==='expired';
  const awaiting=order.state==='awaiting_payment'||order.state==='draft';
  const isCancelled=order.state==='cancelled';
  if(!seenStates.has(order.state)){
    seenStates.add(order.state);
    track('order_view',{source:'order',order_state:order.state,items:order.items.length,value:order.totals.total});
    if(awaiting) track('payment_instructions_view',{source:'order',order_state:order.state});
  }
  const download=order.download||null;
  let closedHtml='';
  if(closed){
    const head=isCancelled?'الطلب ملغي':'الطلب منتهي';
    const body=isCancelled
      ? 'الطلب ده اتلغى، ومفيش أي مبلغ مستحق عليه. الطلب لسه مسجل عند المتجر، ولو حوّلت فلوس أو عندك سؤال كلّم المتجر على واتساب برقم الطلب '+order.reference+'.'
      : 'مدة صلاحية الطلب ده خلصت، ومفيش أي مبلغ مستحق عليه. الطلب لسه مسجل عند المتجر، ولو لسه عايز المنتج اعمله طلب جديد أو كلّم المتجر على واتساب برقم الطلب '+order.reference+'.';
    closedHtml='<div class="cx-card" id="closedCard"><h2>'+head+'</h2><p>'+body+'</p>'
      +'<div class="cx-actions"><a class="ds-btn ds-btn--primary" id="closedWhatsApp" target="_blank" rel="noopener noreferrer">كلّم المتجر على واتساب</a></div>'
      +'<p class="cx-note">مفيش دفع مطلوب، ومفيش رابط تحميل على طلب ملغي أو منتهي.</p></div>';
  }
  const stagesHtml='<p class="cx-muted">مراحل الطلب: <span dir="ltr">'+FLOW.map((st)=>LABELS[st]||st).join(' \u2190 ')+'</span>'
    +(closed?' · الحالة: '+(LABELS[order.state]||order.state):'')+'</p>';
  /* The seller can pull a link back. Then there is no download to show, and the
     page must say so instead of still claiming the link is ready. */
  const withdrawn=!download&&paid&&Boolean(order.delivery?.revokedAt);
  const label=withdrawn?'مدفوع — الرابط اتسحب':(LABELS[order.state]||order.state);
  /* A cancelled or expired order shows what it was for, never a number that reads
     like money owed. The card above says nothing is due, so the totals block has to
     say the same thing: the amount is the price the order carried, struck through,
     and what the buyer owes is a separate, explicit zero. */
  const totalsHtml=closed
    ? `<div class="cx-total"><span>قيمة الطلب ${isCancelled?'(اتلغى)':'(انتهت صلاحيته)'}</span><strong style="text-decoration:line-through">${money(order.totals.total)}</strong></div>
       <div class="cx-total"><span>المستحق عليك</span><strong>0 جنيه</strong></div>`
    : `<div class="cx-total"><span>الإجمالي</span><strong>${money(order.totals.total)}</strong></div>`;
  body.innerHTML=`
  <div class="cx-card">
    <div class="cx-row"><div><small>رقم الطلب</small><br><strong dir="ltr">${order.reference}</strong></div><span class="cx-state" data-state="${order.state}">${label}</span></div>
    ${order.items.map((i)=>`<div class="cx-row"><div><strong>${i.name}</strong><br><small>${i.qty} × ${money(i.price)}</small></div><strong>${money(i.price*i.qty)}</strong></div>`).join('')}
    ${totalsHtml}
  </div>
  ${withdrawn?`<div class="cx-card" id="withdrawnCard">
    <h2>رابط التحميل اتسحب</h2>
    <p class="cx-muted">الرابط اللي كان معاك اتوقف. طلبك ${order.reference} لسه مسجل عند المتجر — ابعتلنا على واتساب ونبعته تاني.</p>
    <div class="cx-actions"><a class="ds-btn ds-btn--primary" id="withdrawnWhatsApp" target="_blank" rel="noopener noreferrer">كلّم المتجر على واتساب</a></div>
  </div>`:''}
  ${download?`<div class="cx-card" id="downloadCard">
    <h2>${download.ready?'الملفات جاهزة':'الملف بيتجهز'}</h2>
    ${download.ready
      ? `<p>الدفع اتأكد، وتقدر تحمّل طلبك دلوقتي. الرابط مربوط بالطلب ده بس.</p>
         <div class="cx-actions"><a class="ds-btn ds-btn--primary" id="downloadBtn">حمّل الملفات</a><a class="ds-btn" id="downloadPageBtn">افتح صفحة التحميل</a></div>
         <p class="cx-muted">الرابط صالح لحد ${when(download.expiresAt)}.${download.size?` حجم الملف ${size(download.size)}.`:''}</p>`
      : `<p>الدفع اتأكد، والملف بيترفع حالًا. الصفحة دي بتتحدث لوحدها، ومش محتاج تعمل حاجة.</p>
         <p class="cx-muted">الرابط صالح لحد ${when(download.expiresAt)}.</p>`}
  </div>`:''}
  ${closedHtml}
  ${awaiting?`<div class="cx-card cx-pay">
    <h2>طريقة الدفع</h2>
    <p>${pay.lines[0]}</p>
    <p>${pay.lines[1]}</p>
    <p class="cx-muted">${pay.lines[2]}</p>
    <p>المبلغ: <strong>${pay.amount}</strong> — الرقم: <strong>${pay.number}</strong> — ملاحظة التحويل: <strong>${pay.note}</strong></p>
    <div class="cx-actions"><a class="ds-btn ds-btn--primary" id="waBtn" target="_blank" rel="noopener noreferrer">ابعت الطلب على واتساب</a><button class="ds-btn" type="button" id="copyNote">انسخ رقم الطلب</button></div>
    <p class="cx-note">الطلب مش مدفوع لحد ما صاحب المتجر يأكد استلام التحويل. مفيش تأكيد تلقائي من المتصفح، ومفيش رابط تحميل قبل التأكيد.</p>
  </div>`:''}
  ${stagesHtml}
  <p class="cx-muted"><button class="ds-btn" type="button" id="refresh">حدّث الحالة</button> <span id="autoNote"></span></p>`;
  const closedBtn=document.getElementById('closedWhatsApp');
  if(closedBtn){
    const text=encodeURIComponent('مرحبًا، بخصوص الطلب '+order.reference+' — عندي سؤال.');
    closedBtn.href='https://wa.me/'+STORE_WHATSAPP+'?text='+text;
    closedBtn.addEventListener('click',()=>track('closed_order_contact',{source:'order',order_state:order.state}));
  }
  const intro=document.getElementById('orderIntro');
  if(intro){
    if(closed) intro.textContent=isCancelled
      ? 'الطلب ده اتلغى، ومفيش مبلغ مستحق عليه. تفاصيله تحت، ولو عندك سؤال كلّم المتجر على واتساب.'
      : 'مدة صلاحية الطلب ده خلصت، ومفيش مبلغ مستحق عليه. لو لسه عايز المنتج اعمله طلب جديد، أو كلّم المتجر على واتساب.';
    else if(paid) intro.textContent='الدفع اتأكد، ورابط التحميل تحت. تقدر ترجع للصفحة دي في أي وقت من نفس الجهاز.';
    else intro.textContent='الطلب متسجل على السيرفر برقم ترجعله في أي وقت من نفس الجهاز. أول ما صاحب المتجر يأكد استلام الدفع، رابط التحميل بيظهر هنا لوحده — من غير ما تعمل حاجة.';
  }
  const withdrawnBtn=document.getElementById('withdrawnWhatsApp');
  if(withdrawnBtn){
    const text=encodeURIComponent(`مرحبًا، رابط التحميل لطلب ${order.reference} وقف. ممكن تبعتهولي تاني؟`);
    withdrawnBtn.href=`https://wa.me/${STORE_WHATSAPP}?text=${text}`;
    withdrawnBtn.addEventListener('click',()=>track('delivery_withdrawn_contact',{source:'order'}));
  }
  const downloadBtn=document.getElementById('downloadBtn');
  if(downloadBtn){downloadBtn.href=download.link;downloadBtn.addEventListener('click',()=>track('download_click',{source:'order',cta_location:'delivery'}));}
  const pageBtn=document.getElementById('downloadPageBtn');
  if(pageBtn) pageBtn.href=download.page;
  const waButton=document.getElementById('waBtn');
  if(waButton){waButton.href=whatsappHandoff(order);waButton.addEventListener('click',()=>track('whatsapp_handoff_click',{source:'order',cta_location:'payment'}));}
  document.getElementById('copyNote')?.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(order.reference)}catch{}
  });
  document.getElementById('refresh').onclick=()=>load({manual:true});
}

async function load({manual=false}={}){
  if(!/^DE-[0-9]{6}-[A-Z0-9]{4}$/.test(ref)) return notice('رقم الطلب مش صحيح','افتح الصفحة من رابط الطلب أو من السلة.');
  if(!token) return notice('مفيش صلاحية لعرض الطلب على الجهاز ده','الطلب متسجل على السيرفر، بس المتصفح ده مش اللي اتعمل عليه. افتح رابط الطلب من نفس الجهاز، أو كلّم المتجر على واتساب برقم الطلب.');
  if(timer){ clearTimeout(timer); timer=null; }
  try{
    const order=await apiGetOrder(ref,token);
    render(order);
    // Keep the page honest while the seller has not confirmed yet: no stale
    // "awaiting payment" screen sitting there after the payment landed.
    const waiting=order.state==='awaiting_payment'||(order.state==='paid'&&!order.download?.ready);
    if(waiting){
      const note=document.getElementById('autoNote');
      if(note) note.textContent='· بتتحدث لوحدها كل 15 ثانية';
      timer=setTimeout(()=>load(),15000);
    }
  }catch(err){
    if(err.status===404) notice('مفيش طلب بالرقم ده','اتأكد من رقم الطلب. لو الطلب اتعمل من جهاز تاني، افتحه من نفس الجهاز.');
    else notice('تعذر تحميل الطلب دلوقتي','جرّب تحديث الصفحة بعد شوية.');
  }
}
load();
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) load(); });
