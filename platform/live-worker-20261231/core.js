// Digital Execution Platform core — pure logic, storage-agnostic, testable.
export const PRODUCTS=[
["restock-desk","ReStock Desk","إدارة مخزون وتنبيهات إعادة طلب للمحلات الصغيرة",299,"operations"],
["business-os-unified","باكدج إدارة الأعمال الموحّد","نظام تشغيل موحد لإدارة الأعمال",499,"business"],
["freelancer-business-os","باكدج الفريلانسر الاحترافي","إدارة عملاء ومشاريع وفواتير للفريلانسر",299,"business"],
["graphic-designer-business-os","باكدج إدارة أعمال مصمم الجرافيك","إدارة طلبات وعملاء مصمم الجرافيك",299,"creative"],
["social-seller-ecommerce-os","باكدج إدارة البيع أونلاين الاحترافي","إدارة مبيعات وطلبات البيع أونلاين",299,"commerce"],
["clinic-medical-center-os","باكدج إدارة العيادات والمراكز الاحترافي","تنظيم حجوزات ومتابعة عيادة",299,"health"],
["lawyer-professional-toolkit","باكدج المحامي الاحترافي","أدوات تنظيم قضايا ومواعيد",299,"professional"],
["professional-services-office-os","باكدج إدارة مكاتب الخدمات المهنية","إدارة مكتب خدمات مهنية",299,"professional"],
["teacher-professional-toolkit","باكدج المدرس الاحترافي","تنظيم حصص وطلاب ومتابعة",299,"education"],
["agricultural-engineer-toolkit","باكدج المهندس الزراعي الاحترافي","أدوات متابعة وتخطيط زراعي",299,"agriculture"],
].map(([slug,name,desc,price,cat])=>({id:slug,slug,name,desc,price,currency:"EGP",cat,type:"paid",published:true,url:`/products/${slug}/`,features:["تشغيل ذاتي دون شرح","قوالب جاهزة","تحديثات الإصدار"],format:"حزمة رقمية جاهزة",language:"عربي",updated:"الإصدار الحالي",delivery:"تنزيل آمن من حسابك بعد تأكيد الدفع",license:"استخدام شخصي أو داخل نشاطك، من غير إعادة بيع أو مشاركة الملفات",support:"معمول يشتغل لوحده من أول فتح، من غير شرح أو دعم فني",includes:["المنتج كاملًا بصيغته الرقمية","قوالب وأمثلة جاهزة للبدء","تحديثات الإصدار الحالي"]}));
export const TOOLS=[
{id:"profit-calc",image:"assets/social/free-profit-margin-20261230.png",name:"حاسبة الربح والهامش",desc:"احسب الربح ونسبة الهامش وسعر البيع",kind:"calculator",published:true},
{id:"discount-calc",image:"assets/social/free-discount-calculator-20261230.png",name:"حاسبة الخصم",desc:"احسب السعر بعد الخصم وقيمة التوفير",kind:"discount",published:true},
{id:"word-counter",image:"assets/social/free-word-counter-20261230.png",name:"عداد الكلمات",desc:"عدّ الكلمات والحروف وزمن القراءة",kind:"text",published:true},
{id:"password-gen",image:"assets/social/free-password-generator-20261230.png",name:"مولد كلمات مرور قوية",desc:"توليد محلي آمن دون إرسال أي بيانات",kind:"password",published:true}];
export const RESOURCES=[
{id:"inventory-checklist",image:"assets/social/free-inventory-checklist-20261230.png",name:"قائمة فحص المخزون الأسبوعية",desc:"قالب جاهز للطباعة والمتابعة",format:"TXT",published:true,body:"قائمة فحص المخزون\n- عدّ الأصناف سريعة الحركة\n- راجع حد إعادة الطلب\n- سجل التالف والمنتهي\n- حدّث الأسعار"},
{id:"content-calendar",image:"assets/social/free-content-calendar-20261230.png",name:"تقويم محتوى 30 يوم",desc:"هيكل تخطيط محتوى شهري",format:"CSV",published:true,body:"day,idea,channel,status\n1,تعريف سريع بالمنتج,Facebook,منشور\n2,نصيحة عملية للجمهور,Instagram,منشور\n3,قصة عميل استفاد,Facebook,مسودة\n4,سؤال تفاعلي,Instagram,منشور\n5,عرض المنتج من الداخل,Instagram,تصوير\n6,خطأ شائع وحله,Facebook,منشور\n7,ملخص الأسبوع,LinkedIn,مسودة\n8,قبل وبعد لنتيجة حقيقية,Instagram,منشور\n9,أداة مجانية من المتجر,Facebook,منشور\n10,شرح خطوة بخطوة,YouTube,سكربت\n11,رأي عميل,Instagram,منشور\n12,مقارنة بين حلّين,LinkedIn,مسودة\n13,سؤال في الاستوري,Instagram,استوري\n14,تحدي بسيط للجمهور,Facebook,منشور\n15,إحصائية عن وقت العمل,LinkedIn,منشور\n16,عرض خلف الكواليس,Instagram,تصوير\n17,نصيحة محاسبية قصيرة,Facebook,منشور\n18,قائمة أدوات الأسبوع,Instagram,منشور\n19,حالة استخدام لصناعة معينة,LinkedIn,مسودة\n20,رد على اعتراض السعر,Facebook,منشور\n21,استطلاع رأي,Instagram,استوري\n22,ملف مجاني جديد,Facebook,منشور\n23,تجربة الأداة في فيديو,YouTube,سكربت\n24,سؤال وجواب سريع,Instagram,منشور\n25,خطوات أول أسبوع مع المنتج,Facebook,منشور\n26,مقارنة قبل الشراء وبعده,LinkedIn,مسودة\n27,شهادة مصوّرة من عميل,Instagram,تصوير\n28,نصيحة تنظيمية,Facebook,منشور\n29,ملخص أهم ٣ منشورات,Instagram,منشور\n30,دعوة للتجربة المجانية,Facebook,منشور"},
{id:"invoice-template",image:"assets/social/free-invoice-template-20261230.png",name:"قالب فاتورة بسيط",desc:"فاتورة نصية قابلة للتعديل",format:"TXT",published:true,body:"فاتورة رقم: \nالعميل: \nالبند | الكمية | السعر\nالإجمالي: "}];
export const COUPONS={WELCOME10:{pct:10,active:true},LAUNCH20:{pct:20,active:true}};
export function seedState(){return{products:structuredClone(PRODUCTS),tools:structuredClone(TOOLS),resources:structuredClone(RESOURCES),users:[],sessions:{},orders:[],events:[],secret:crypto.randomUUID()+crypto.randomUUID()};}
export const uid=()=>crypto.randomUUID();
export function priceCart(state,items,coupon){
  let subtotal=0;const lines=[];
  for(const it of items||[]){const p=state.products.find(x=>x.id===it.id&&x.published);if(!p)throw new Error("product_not_found:"+it.id);
    const qty=Math.min(99,Math.max(1,it.qty|0||1));lines.push({id:p.id,name:p.name,price:p.price,qty});subtotal+=p.price*qty;}
  let discount=0;const c=coupon?COUPONS[String(coupon).toUpperCase()]:null;
  if(coupon&&(!c||!c.active))throw new Error("coupon_invalid");
  if(c)discount=Math.round(subtotal*c.pct/100);
  return{lines,subtotal,discount,total:subtotal-discount,coupon:c?String(coupon).toUpperCase():null};}
async function pbkdf2(pw,salt){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveBits"]);
  const b=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:100000,hash:"SHA-256"},k,256);
  return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
export async function register(state,email,pw,adminEmail){
  email=String(email||"").toLowerCase().trim();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||String(pw).length<8)throw new Error("invalid_credentials");
  if(state.users.some(u=>u.email===email))throw new Error("email_exists");
  const salt=uid();const u={id:uid(),email,salt,hash:await pbkdf2(pw,salt),role:adminEmail&&email===adminEmail.toLowerCase()?"admin":"customer",createdAt:Date.now()};
  state.users.push(u);return publicUser(u);}
export async function login(state,email,pw){const u=state.users.find(x=>x.email===String(email).toLowerCase().trim());
  if(!u||await pbkdf2(pw,u.salt)!==u.hash)throw new Error("invalid_login");
  const token=uid()+uid();state.sessions[token]={userId:u.id,exp:Date.now()+7*864e5};return{token,user:publicUser(u)};}
export const publicUser=u=>({id:u.id,email:u.email,role:u.role});
export function authUser(state,token){const s=token&&state.sessions[token];if(!s||s.exp<Date.now())return null;
  const u=state.users.find(x=>x.id===s.userId);return u?publicUser(u):null;}
export function createOrder(state,user,items,coupon){const cart=priceCart(state,items,coupon);
  const o={id:uid(),userId:user.id,...cart,status:"pending_payment",createdAt:Date.now(),invoice:"INV-"+Date.now().toString(36).toUpperCase()};
  state.orders.push(o);return o;}
async function hmac(secret,msg){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const s=await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(msg));
  return[...new Uint8Array(s)].map(x=>x.toString(16).padStart(2,"0")).join("");}
// Sandbox payment: server-side verification only. Real provider replaces sign/verify, never client trust.
export async function sandboxPay(state,orderId){const o=state.orders.find(x=>x.id===orderId);if(!o)throw new Error("order_not_found");
  const payload={orderId,amount:o.total,status:"paid",ref:"sandbox_"+uid().slice(0,8)};
  return{payload,signature:await hmac(state.secret,JSON.stringify(payload))};}
export async function verifyPayment(state,payload,signature){
  if(await hmac(state.secret,JSON.stringify(payload))!==signature)throw new Error("bad_signature");
  const o=state.orders.find(x=>x.id===payload.orderId);if(!o||o.total!==payload.amount)throw new Error("amount_mismatch");
  if(o.status==="paid")return o; // idempotent webhook
  o.status="paid";o.paidAt=Date.now();o.paymentRef=payload.ref;return o;}
export async function downloadToken(state,user,productId){
  const owned=state.orders.some(o=>o.userId===user.id&&o.status==="paid"&&o.lines.some(l=>l.id===productId));
  if(!owned)throw new Error("not_entitled");
  const exp=Date.now()+15*60e3;const sig=await hmac(state.secret,`${user.id}.${productId}.${exp}`);
  return{url:`/api/download/${productId}?u=${user.id}&exp=${exp}&sig=${sig}`,exp};}
export async function verifyDownload(state,productId,u,exp,sig){
  if(+exp<Date.now())return false;return await hmac(state.secret,`${u}.${productId}.${exp}`)===sig;}
export const normalizeText=v=>String(v||"").toLowerCase().replace(/[ً-ٰٟ]/g,"").replace(/[إأآا]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/ؤ/g,"و").replace(/ئ/g,"ي").trim();
export function searchCatalog(state,q="",cat="",type=""){const nq=normalizeText(q);
  return state.products.filter(p=>p.published&&(!cat||p.cat===cat)&&(!type||type==="all"||(type==="free"?p.price===0:p.price>0))&&(!nq||normalizeText(p.name+" "+p.desc+" "+p.slug+" "+(p.features||[]).join(" ")).includes(nq)));}
export function relatedProducts(state,id,limit=3){const cur=state.products.find(p=>p.id===id);if(!cur)return[];
  return state.products.filter(p=>p.published&&p.id!==id).sort((a,b)=>(b.cat===cur.cat)-(a.cat===cur.cat)||a.price-b.price).slice(0,limit);}
export function bundleFor(state,id){const cur=state.products.find(p=>p.id===id);if(!cur)return null;
  const mate=state.products.find(p=>p.id==="business-os-unified"&&p.id!==id)||relatedProducts(state,id,1)[0];if(!mate)return null;
  return{items:[cur,mate],total:cur.price+mate.price,reason:"واحد يركز على شغلك اليومي، والتاني ينظم الإدارة كلها من مكان واحد"};}
export function track(state,type,meta={}){state.events.push({type,meta,at:Date.now()});if(state.events.length>5000)state.events.splice(0,1000);}
export function adminUpsert(state,user,kind,item){if(user?.role!=="admin")throw new Error("forbidden");
  const list=state[kind];if(!Array.isArray(list))throw new Error("bad_kind");
  const i=list.findIndex(x=>x.id===item.id);if(i>=0)list[i]={...list[i],...item};else list.push(item);return item;}