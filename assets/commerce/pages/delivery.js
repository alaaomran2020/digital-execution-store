/* The page script for /delivery/, in its own file so the page can run under a
   strict Content-Security-Policy: script-src 'self' with no 'unsafe-inline'.
   Behaviour is unchanged from the inline module it replaces. */
import {apiCheckLink} from '/assets/commerce/commerce.js';
// The last step of the funnel: the buyer opened a real delivery link and took the
// file. Nothing leaves the browser unless a sink is on in /data/analytics-config.json.
import {track} from '/assets/analytics/measure.js';
const body=document.getElementById('deliveryBody');
const params=new URLSearchParams(location.search);
const ref=params.get('ref')||'';
const token=params.get('t')||'';
const downloadUrl=`/api/download?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(token)}`;
const when=(iso)=>{ try{ return new Date(iso).toLocaleString('ar-EG'); }catch{ return ''; } };

function refuse(title,detail){
  body.innerHTML=`<div class="cx-card"><p class="cx-warn">الرابط غير صالح: ${title}</p><p class="cx-muted">${detail||''}</p><p class="cx-muted">لو محتاج الملف، كلّم المتجر على واتساب برقم الطلب.</p><p><a class="ds-btn" href="https://wa.me/201011673107?text=${encodeURIComponent('عايز رابط تحميل جديد للطلب '+ref)}" target="_blank" rel="noopener noreferrer">اطلب رابط جديد</a></p></div>`;
}

const REASONS={
  malformed:['الرابط ناقص','الرابط مش كامل. انسخه كله من الرسالة.'],
  'unknown token':['الرابط مش معروف','يمكن الرابط قديم واتشال. اطلب رابط جديد.'],
  'bad signature or wrong order':['الرابط مش مطابق للطلب','الرابط ده اتعمل لطلب تاني، أو اتعدّل.'],
  revoked:['الرابط اتلغى','المتجر لغى الرابط ده. اطلب رابط جديد.'],
  expired:['الرابط انتهت صلاحيته','الصلاحية كانت لحد وقت معين وخلصت. اطلب رابط جديد.'],
  'download secret is not configured':['التحميل مش متفعّل','المتجر لسه مظبطش التخزين. كلّمه على واتساب.'],
};

async function run(){
  if(!ref||!token) return refuse('الرابط ناقص','افتح الرابط كامل من الرسالة اللي وصلك.');
  try{
    const check=await apiCheckLink(ref,token);
    body.innerHTML=`<div class="cx-card">
      <div class="cx-row"><div><small>رقم الطلب</small><br><strong dir="ltr">${check.reference}</strong></div><span class="cx-state" data-state="delivered">تم التسليم</span></div>
      <p class="cx-note">الرابط صالح لحد ${when(check.expiresAt)}، ومربوط بالطلب ده بس. التحقق بيحصل على السيرفر عند كل تحميل.</p>
      <div class="cx-actions"><a class="ds-btn ds-btn--primary" id="dl">حمّل الملف</a></div>
      <p class="cx-muted">لو الملف لسه مش مرفوع على المتجر، التحميل بيرجع رسالة واضحة بدل ملف فاضي.</p>
    </div>`;
    const dl=document.getElementById('dl');
    dl.href=downloadUrl;
    dl.addEventListener('click',()=>{ track('download_click',{source:'delivery',cta_location:'delivery'}); setTimeout(run, 1500); });
    track('delivery_view',{source:'delivery',order_state:'delivered'});
  }catch(err){
    const [title,detail]=REASONS[err.code]||['مش قادر أتحقق من الرابط','جرّب تاني بعد شوية، أو اطلب رابط جديد من المتجر.'];
    track('delivery_link_rejected',{source:'delivery',error_code:String(err.code||err.status||'')});
    refuse(title,detail);
  }
}
run();
