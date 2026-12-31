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
{id:"profit-calc",name:"حاسبة الربح والهامش",desc:"احسب الربح ونسبة الهامش وسعر البيع",kind:"calculator",published:true},
{id:"discount-calc",name:"حاسبة الخصم",desc:"احسب السعر بعد الخصم وقيمة التوفير",kind:"discount",published:true},
{id:"word-counter",name:"عداد الكلمات",desc:"عدّ الكلمات والحروف وزمن القراءة",kind:"text",published:true},
{id:"password-gen",name:"مولد كلمات مرور قوية",desc:"توليد محلي آمن دون إرسال أي بيانات",kind:"password",published:true}];
export const RESOURCES=[
{id:"inventory-checklist",name:"قائمة فحص المخزون الأسبوعية",desc:"قالب جاهز للطباعة والمتابعة",format:"TXT",published:true,body:"قائمة فحص المخزون\n- عدّ الأصناف سريعة الحركة\n- راجع حد إعادة الطلب\n- سجل التالف والمنتهي\n- حدّث الأسعار"},
{id:"content-calendar",name:"تقويم محتوى 30 يوم",desc:"هيكل تخطيط محتوى شهري",format:"CSV",published:true,body:"day,idea,channel,status\n1,تعريف بالمنتج,Facebook,draft\n2,نصيحة عملية,Instagram,draft"},
{id:"invoice-template",name:"قالب فاتورة بسيط",desc:"فاتورة نصية قابلة للتعديل",format:"TXT",published:true,body:"فاتورة رقم: \nالعميل: \nالبند | الكمية | السعر\nالإجمالي: "}];
export const COUPONS={WELCOME10:{pct:10,active:true},LAUNCH20:{pct:20,active:true}};
export function seedState(){return{products:structuredClone(PRODUCTS),tools:structuredClone(TOOLS),resources:structuredClone(RESOURCES),users:[],sessions:{},orders:[],events:[],secret:crypto.randomUUID()+crypto.randomUUID()};}
export const uid=()=>crypto.randomUUID();
export function safeEqual(a,b){a=String(a||"");b=String(b||"");let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;}
const bad=m=>{throw new Error(m)};
export function priceCart(state,items,coupon){
  if(!Array.isArray(items)||items.length>20)bad("cart_invalid");
  if(coupon&&String(coupon).length>32)bad("coupon_invalid");
  let subtotal=0;const lines=[];const seen=new Map();
  for(const it of items){if(!it||typeof it.id!=="string")bad("cart_invalid");const p=state.products.find(x=>x.id===it.id&&x.published);if(!p)bad("product_not_found");
    const qty=it.qty===undefined?1:it.qty;if(!Number.isInteger(qty)||qty<1||qty>99)bad("cart_invalid");
    if(seen.has(p.id)){seen.get(p.id).qty+=qty;if(seen.get(p.id).qty>99)bad("cart_invalid");}else{const l={id:p.id,name:p.name,price:p.price,qty};seen.set(p.id,l);lines.push(l);}subtotal+=p.price*qty;}
  let discount=0;const c=coupon?COUPONS[String(coupon).toUpperCase()]:null;
  if(coupon&&(!c||!c.active))throw new Error("coupon_invalid");
  if(c)discount=Math.round(subtotal*c.pct/100);
  return{lines,subtotal,discount,total:subtotal-discount,coupon:c?String(coupon).toUpperCase():null};}
async function pbkdf2(pw,salt){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveBits"]);
  const b=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:100000,hash:"SHA-256"},k,256);
  return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
export async function register(state,email,pw,adminEmail){
  email=String(email||"").toLowerCase().trim();
  if(email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||String(pw).length<8||String(pw).length>128)throw new Error("invalid_credentials");
  if(state.users.some(u=>u.email===email))throw new Error("email_exists");
  const salt=uid();const u={id:uid(),email,salt,hash:await pbkdf2(pw,salt),role:adminEmail&&email===adminEmail.toLowerCase()?"admin":"customer",createdAt:Date.now()};
  state.users.push(u);return publicUser(u);}
export async function login(state,email,pw){const u=state.users.find(x=>x.email===String(email).toLowerCase().trim());
  if(!u||!safeEqual(await pbkdf2(String(pw||"").slice(0,128),u.salt),u.hash))throw new Error("invalid_login");
  for(const[k,v]of Object.entries(state.sessions))if(v.exp<Date.now())delete state.sessions[k];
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
  if(!payload||payload.status!=="paid"||typeof payload.orderId!=="string"||!Number.isFinite(payload.amount))throw new Error("bad_signature");
  if(!safeEqual(await hmac(state.secret,JSON.stringify(payload)),signature))throw new Error("bad_signature");
  const o=state.orders.find(x=>x.id===payload.orderId);if(!o||o.total!==payload.amount)throw new Error("amount_mismatch");
  if(o.status==="paid")return o; // idempotent webhook
  o.status="paid";o.paidAt=Date.now();o.paymentRef=payload.ref;return o;}
export async function downloadToken(state,user,productId){
  const owned=state.orders.some(o=>o.userId===user.id&&o.status==="paid"&&o.lines.some(l=>l.id===productId));
  if(!owned)throw new Error("not_entitled");
  const exp=Date.now()+15*60e3;const sig=await hmac(state.secret,`${user.id}.${productId}.${exp}`);
  return{url:`/api/download/${productId}?u=${user.id}&exp=${exp}&sig=${sig}`,exp};}
export async function verifyDownload(state,productId,u,exp,sig){
  const e=+exp;if(!Number.isFinite(e)||e<Date.now()||e>Date.now()+16*60e3)return false;return safeEqual(await hmac(state.secret,`${u}.${productId}.${exp}`),sig);}
export const normalizeText=v=>String(v||"").toLowerCase().replace(/[ً-ٰٟ]/g,"").replace(/[إأآا]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/ؤ/g,"و").replace(/ئ/g,"ي").trim();
export function searchCatalog(state,q="",cat="",type=""){const nq=normalizeText(String(q).slice(0,120));
  return state.products.filter(p=>p.published&&(!cat||p.cat===cat)&&(!type||type==="all"||(type==="free"?p.price===0:p.price>0))&&(!nq||normalizeText(p.name+" "+p.desc+" "+p.slug+" "+(p.features||[]).join(" ")).includes(nq)));}
export function relatedProducts(state,id,limit=3){const cur=state.products.find(p=>p.id===id);if(!cur)return[];
  return state.products.filter(p=>p.published&&p.id!==id).sort((a,b)=>(b.cat===cur.cat)-(a.cat===cur.cat)||a.price-b.price).slice(0,limit);}
export function bundleFor(state,id){const cur=state.products.find(p=>p.id===id);if(!cur)return null;
  const mate=state.products.find(p=>p.id==="business-os-unified"&&p.id!==id)||relatedProducts(state,id,1)[0];if(!mate)return null;
  return{items:[cur,mate],total:cur.price+mate.price,reason:"واحد يركز على شغلك اليومي، والتاني ينظم الإدارة كلها من مكان واحد"};}
export function track(state,type,meta={}){if(!["pageview","order_created","order_paid","download","resource_download"].includes(type))type="pageview";state.events.push({type,meta:{},at:Date.now()});if(state.events.length>5000)state.events.splice(0,1000);}
export function adminUpsert(state,user,kind,item){if(user?.role!=="admin")throw new Error("forbidden");
  if(!["products","tools","resources"].includes(kind)||!item||!/^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id||""))throw new Error("bad_kind");
  const clean={...item};delete clean.secret;delete clean.hash;delete clean.salt;
  if(clean.name!==undefined)clean.name=String(clean.name).slice(0,160);
  if(clean.desc!==undefined)clean.desc=String(clean.desc).slice(0,500);
  if(clean.price!==undefined&&(!Number.isFinite(clean.price)||clean.price<0||clean.price>1000000))throw new Error("bad_kind");
  const list=state[kind];const i=list.findIndex(x=>x.id===clean.id);if(i>=0)list[i]={...list[i],...clean};else list.push(clean);return clean;}
