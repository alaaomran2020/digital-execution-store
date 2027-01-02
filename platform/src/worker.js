import*as C from"./core.js";
import{HTML}from"./ui.js";
const SEC={"x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY","permissions-policy":"camera=(), microphone=(), geolocation=()","cache-control":"no-store"};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{"content-type":"application/json; charset=utf-8",...SEC}});
export class PlatformDO{
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.rates=new Map();}
 async state(){if(!this.s){this.s=await this.ctx.storage.get("state")||C.seedState();if(C.syncCatalog(this.s))await this.save();}return this.s;}
 async save(){await this.ctx.storage.put("state",this.s);}
 async fetch(req){const s=await this.state(),u=new URL(req.url),p=u.pathname;
  const ip=req.headers.get("cf-connecting-ip")||"local",rk=ip+p,now=Date.now(),win=(this.rates.get(rk)||[]).filter(t=>now-t<60000);
  win.push(now);this.rates.set(rk,win);const limit=p.startsWith("/api/login")||p.startsWith("/api/register")?12:(p==="/api/track"?60:(p.startsWith("/api/delivery/")||p.startsWith("/api/download/")?30:120));
  if(win.length>limit)return J({error:"rate_limited"},429);
  if(+(req.headers.get("content-length")||0)>65536)return J({error:"payload_too_large"},413);
  let body={};if(req.method==="POST"||req.method==="PUT"){const txt=await req.text();if(txt.length>65536)return J({error:"payload_too_large"},413);try{body=txt?JSON.parse(txt):{}}catch{return J({error:"invalid_json"},400)}}
  if(!body||typeof body!=="object"||Array.isArray(body))return J({error:"invalid_json"},400);
  const user=C.authUser(s,(req.headers.get("authorization")||"").replace("Bearer ",""));
  try{
   if(p==="/api/catalog"&&req.method==="GET"){const products=C.searchCatalog(s,u.searchParams.get("q")||"",u.searchParams.get("cat")||"",u.searchParams.get("type")||"");return J({products,total:s.products.filter(x=>x.published).length,shown:products.length,tools:s.tools.filter(t=>t.published),resources:s.resources.filter(r=>r.published).map(({body,...r})=>r)});}
   if(p.startsWith("/api/product/")&&req.method==="GET"){const pr=s.products.find(x=>x.slug===p.split("/")[3]&&x.published);return pr?J(pr):J({error:"not_found"},404);}
   if(p==="/api/register"&&req.method==="POST"){const r=await C.register(s,body.email,body.password,this.env.ADMIN_EMAIL);await this.save();return J(r,201);}
   if(p==="/api/login"&&req.method==="POST"){const r=await C.login(s,body.email,body.password);await this.save();return J(r);}
   if(p==="/api/me"&&req.method==="GET")return user?J({user,orders:s.orders.filter(o=>o.userId===user.id)}):J({error:"unauthorized"},401);
   if(p==="/api/cart/price"&&req.method==="POST")return J(C.priceCart(s,body.items,body.coupon));
   if(p==="/api/orders"&&req.method==="POST"){if(!user)return J({error:"unauthorized"},401);
     const o=C.createOrder(s,user,body.items,body.coupon);o.lines.forEach((l,i)=>C.countFunnel(s,"order_created",{productId:l.id,countStep:i===0}));await this.save();return J(o,201);}
   if(p==="/api/pay/sandbox"&&req.method==="POST"){if(this.env.ALLOW_SANDBOX_PAYMENT!=="true")return J({error:"payment_unavailable"},403);if(!user)return J({error:"unauthorized"},401);
     const o=s.orders.find(x=>x.id===body.orderId&&x.userId===user.id);if(!o)return J({error:"not_found"},404);
     const wasPaid=o.status==="paid";const pay=await C.sandboxPay(s,o.id);const done=await C.verifyPayment(s,pay.payload,pay.signature);
     if(!wasPaid)C.countFunnel(s,"payment_confirmed");await this.save();return J(done);}
   if(p==="/api/pay/webhook"&&req.method==="POST"){const prev=s.orders.find(x=>x.id===body.payload?.orderId)?.status;const o=await C.verifyPayment(s,body.payload,body.signature);if(prev!=="paid")C.countFunnel(s,"payment_confirmed");await this.save();return J({ok:true,status:o.status});}
   const servePackage=async(key,filename,productId)=>{
     if(!this.env.PAID_DELIVERY)return J({error:"delivery_unavailable"},503);
     const obj=await this.env.PAID_DELIVERY.get(key);
     if(!obj)return J({error:"package_missing"},404);
     C.countFunnel(s,"delivery_download",{productId});await this.save();
     return new Response(obj.body,{headers:{"content-type":"application/zip","content-disposition":`attachment; filename="${filename}"`,"cache-control":"no-store","x-content-type-options":"nosniff"}});};
   if(p==="/api/admin/confirm"&&req.method==="POST"){
     const r=await C.confirmManualPayment(s,user,body.orderId,{phone:body.phone,ttlHours:body.ttlHours});
     if(!r.idempotent)C.countFunnel(s,"payment_confirmed");await this.save();
     const whatsappUrl=r.url?C.whatsappDeliveryUrl(r.order.phone,u.origin,r.url,r.order.invoice):null;
     return J({order:r.order,delivery:r.delivery,url:r.url,whatsappUrl,idempotent:r.idempotent});}
   if(p==="/api/admin/delivery/reissue"&&req.method==="POST"){
     const r=await C.reissueDelivery(s,user,body.orderId,{ttlHours:body.ttlHours});await this.save();
     const whatsappUrl=C.whatsappDeliveryUrl(r.order.phone,u.origin,r.url,r.order.invoice);
     return J({order:r.order,delivery:r.delivery,url:r.url,whatsappUrl});}
   if(p==="/api/admin/delivery/revoke"&&req.method==="POST"){
     const r=C.revokeDelivery(s,user,body.orderId);await this.save();return J(r);}
   if(p.startsWith("/api/delivery/")&&req.method==="GET"){
     const st=await C.deliveryStatus(s,p.split("/")[3]);
     if(st.status==="invalid")return J({error:"invalid"},403);
     if(st.status==="gone")return J({error:"gone",exp:st.exp},410);
     return J(st);}
   if(p==="/api/download-token"&&req.method==="POST"){if(!user)return J({error:"unauthorized"},401);
     return J(await C.downloadToken(s,user,body.productId));}
   if(p.startsWith("/api/download/")&&req.method==="GET"){const id=p.split("/")[3];if(!/^[a-z0-9-]+$/.test(id))return J({error:"not_found"},404);
     const pr=s.products.find(x=>x.id===id);const key=C.packageKeyFor(pr);
     const t=u.searchParams.get("t");
     if(t){const v=await C.verifyDeliveryDownload(s,t,id);
       if(v.error==="gone")return J({error:"gone"},410);
       if(v.error==="no_package")return J({error:"no_package"},409);
       if(v.error)return J({error:"invalid"},403);
       return servePackage(v.key,v.filename,id);}
     const ok=await C.verifyDownload(s,id,u.searchParams.get("u"),u.searchParams.get("exp"),u.searchParams.get("sig"));
     if(!ok)return J({error:"invalid_or_expired"},403);
     if(!key)return J({error:"no_package"},409);
     return servePackage(key,`${pr.slug}-${pr.version}.zip`,id);}
   if(p.startsWith("/api/resource/")&&req.method==="GET"){const r=s.resources.find(x=>x.id===p.split("/")[3]&&x.published);if(!r)return J({error:"not_found"},404);
     return new Response(r.body,{headers:{"content-type":"text/plain; charset=utf-8","content-disposition":`attachment; filename="${r.id}.${r.format.toLowerCase()}"`}});}
   if(p==="/api/admin"&&req.method==="GET"){if(user?.role!=="admin")return J({error:"forbidden"},403);
     return J({products:s.products,tools:s.tools,resources:s.resources,orders:s.orders,deliveries:(s.deliveries||[]).map(C.publicDelivery),users:s.users.map(C.publicUser),
       analytics:{orders:s.orders.length,paid:s.orders.filter(o=>o.status==="paid").length,revenue:s.orders.filter(o=>o.status==="paid").reduce((a,o)=>a+o.total,0),funnel7:C.funnelReport(s,7),funnel30:C.funnelReport(s,30)}});}
   if(p==="/api/admin/upsert"&&req.method==="POST"){const r=C.adminUpsert(s,user,body.kind,body.item);await this.save();return J(r);}
   if(p==="/api/track"&&req.method==="POST"){
     const clientSteps=["visit","product_view","add_to_cart","checkout_start"];
     const step=clientSteps.includes(body.step)?body.step:null;
     if(!step)return J({ok:true,counted:false});
     const counted=C.countFunnel(s,step,{productId:typeof body.productId==="string"?body.productId.slice(0,80):null,
       source:typeof body.source==="string"?body.source.slice(0,200):req.headers.get("referer"),
       bot:C.isBotUA(req.headers.get("user-agent"))});
     if(counted)await this.save();return J({ok:true,counted});}
   if(p==="/sitemap.xml"&&req.method==="GET"){const urls=["/","/#free","/#prices","/tools","/resources",...s.products.map(x=>x.url)];
     return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(x=>`<url><loc>https://digital-execution.cc${x}</loc></url>`).join("")}</urlset>`,{headers:{"content-type":"application/xml"}});}
   if(p==="/robots.txt"&&req.method==="GET")return new Response("User-agent: *\nAllow: /\nSitemap: https://digital-execution.cc/sitemap.xml\n");
   if(p==="/api/health"&&req.method==="GET")return J({ok:true,products:s.products.length,tools:s.tools.length,resources:s.resources.length});
   return J({error:"not_found"},404);
  }catch(e){const known=/^(invalid_|email_exists|coupon_invalid|cart_invalid|product_not_found|order_not_found|bad_|amount_mismatch|not_entitled|forbidden|invalid_phone)/;return J({error:known.test(e.message)?e.message:"request_failed"},400);}}}
const DELIVERY_PAGE=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>استلام منتجك | Digital Execution</title><style>body{font-family:system-ui,sans-serif;background:#fbf7f0;color:#1c2430;margin:0;padding:24px}main{max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:24px}button{background:#a84a26;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-size:16px;cursor:pointer;margin:6px 0;width:100%}.muted{color:#5b6572}</style></head><body><main><h1>استلام منتجك</h1><div id="box">بنجهز رابط التحميل…</div></main><script>
const token=location.pathname.split("/")[2];
fetch("/api/delivery/"+encodeURIComponent(token)).then(async r=>{const d=await r.json();const box=document.getElementById("box");
if(r.status===410){box.innerHTML="<p>الرابط ده انتهت صلاحيته أو اتلغى. كلّمنا على واتساب وهنبعتلك رابط جديد.</p>";return}
if(!r.ok){box.innerHTML="<p>الرابط ده مش صالح. اتأكد إنك فتحته زي ما وصلك بالظبط.</p>";return}
box.innerHTML="<p class=muted>طلبك "+(d.invoice||"")+" — الرابط صالح لحد "+new Date(d.exp).toLocaleString("ar-EG")+"</p>"+d.items.map(i=>i.downloadable?'<button onclick="location.href=\'/api/download/'+i.id+'?t='+encodeURIComponent(token)+'\'">نزّل '+i.name+(i.version?" ("+i.version+")":"")+"</button>":"<p>"+i.name+": التسليم هيوصلك يدوي على واتساب.</p>").join("");
}).catch(()=>{document.getElementById("box").textContent="حصلت مشكلة، جرّب تاني بعد شوية."});
</script></body></html>`;
/* The only API paths this Worker itself owns. Everything else under /api/ is the
   store's own API, implemented by the Pages Functions behind this host. */
const DO_API=new Set(["/api/health","/api/catalog","/api/me","/api/register","/api/login","/api/cart/price","/api/pay/sandbox","/api/pay/webhook","/api/download-token","/api/admin","/api/admin/upsert","/api/admin/delivery/reissue","/api/admin/delivery/revoke"]);
/* Path families the DO owns end to end. No Pages Function answers any of them, so
   routing them to the origin would 404: the DO delivery page itself calls
   /api/delivery/<token> and its download buttons call /api/download/<id>. */
const DO_PREFIX=["/api/product/","/api/delivery/","/api/download/","/api/resource/"];
export default{async fetch(req,env){const u=new URL(req.url);
  /* Only the two routes this Worker owns go to the Durable Object. Every other
     /api/* request belongs to the Pages Functions served behind the same host
     (/api/auth/me, /api/orders, /api/admin/*, /api/download, /api/track, ...).
     Answering those from the DO returns 404 for every path it does not know, and
     /api/auth/me is the storefront's own "is there a backend on this host?"
     probe: a 404 makes it hide the cart checkout and the whole seller panel, so
     the live store could not take an order at all. */
  if(DO_API.has(u.pathname)||DO_PREFIX.some(prefix=>u.pathname.startsWith(prefix)))
    return env.PLATFORM.get(env.PLATFORM.idFromName(env.DO_NAME||"main")).fetch(req);
  /* The DO's delivery links are /delivery/<token>; the store's own page is
     /delivery/?ref=...&t=... and must reach the static site instead of being
     answered with the DO's token page. */
  if(/^\/delivery\/[^/]+$/.test(u.pathname))
    return new Response(DELIVERY_PAGE,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY"}});
  if(u.pathname!=="/"&&u.pathname!=="/index.html")return fetch(req);
  return new Response(HTML,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store, no-cache, must-revalidate","x-content-type-options":"nosniff",
   "x-frame-options":"DENY","referrer-policy":"no-referrer","permissions-policy":"camera=(), microphone=(), geolocation=()","content-security-policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: https://digital-execution.cc; font-src https://digital-execution.cc"}});}};
