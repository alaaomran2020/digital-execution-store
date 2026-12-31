import*as C from"./core.js";
import{HTML}from"./ui.js";
const SEC={"x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY","permissions-policy":"camera=(), microphone=(), geolocation=()","cache-control":"no-store"};
const J=(o,s=200,extra={})=>new Response(JSON.stringify(o),{status:s,headers:{"content-type":"application/json; charset=utf-8",...SEC,...extra}});

// One source of truth for the catalogue: the store's public registry
// (/data/products.json in digital-execution-store), not a copy inside this
// Worker. Names, prices, versions, status and cover images therefore change in
// one place and both surfaces follow. The registry is fetched from the Pages
// project's own origin: a subrequest to digital-execution.cc would re-enter this
// Worker. Cached for 60 seconds in the edge cache, so a registry edit shows up
// within a minute without hammering the origin.
const REGISTRY_URL="https://digital-execution-store.pages.dev/data/products.json";
const REG_KEY="https://digital-execution-platform.internal/products-registry-v1";
const REG_TTL=60;
const mapRegistry=(data,previous)=>{
  const prev=new Map((previous||[]).map(p=>[p.slug,p]));
  const list=Array.isArray(data)?data:((data&&Array.isArray(data.products))?data.products:[]);
  return list.filter(p=>p&&p.slug&&p.status==="published").map(p=>{
    const before=prev.get(p.slug)||{};
    const price=Number(p.price)||0;
    return {id:p.slug,slug:p.slug,name:p.name||before.name||p.slug,
      desc:(p.offer&&p.offer.outcome)||p.short_description||before.desc||"",
      price,currency:p.currency||"EGP",
      cat:before.cat||p.segment||"business",
      type:price>0?"paid":"free",published:true,
      url:"/"+(p.product_url||("products/"+p.slug+"/")),
      image:p.image||"",version:p.version||"",
      features:((p.offer&&p.offer.contents)||before.features||[]).slice(0,3),
      format:(p.delivery&&p.delivery.format)||before.format||"حزمة رقمية جاهزة",
      language:"عربي",
      updated:p.version?("الإصدار "+p.version):(before.updated||""),
      delivery:before.delivery||"تنزيل آمن بعد تأكيد الدفع",
      old:(p.commerce&&p.commerce.list_price)||null,
      badge:(p.market&&p.market.badge)||""};
  });
};
// No Cache API here: this runs inside a Durable Object, where `caches` is not
// available. The subrequest itself is cached at the edge for REG_TTL seconds
// (cf.cacheTtl), which is the same short window the catalogue needs.
const REG=async(previous)=>{
  const res=await fetch(REGISTRY_URL,{cf:{cacheTtl:REG_TTL,cacheEverything:true},headers:{accept:"application/json"}});
  if(!res.ok)throw new Error("registry_"+res.status);
  return mapRegistry(await res.json(),previous);
};

export class PlatformDO{
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.rates=new Map();}
 async state(){if(!this.s){this.s=await this.ctx.storage.get("state")||C.seedState();await this.save();}return this.s;}
 async save(){await this.ctx.storage.put("state",this.s);}
 async fetch(req){const s=await this.state(),u=new URL(req.url),p=u.pathname;
  const ip=req.headers.get("cf-connecting-ip")||"local",rk=ip+p,now=Date.now(),win=(this.rates.get(rk)||[]).filter(t=>now-t<60000);
  win.push(now);this.rates.set(rk,win);const limit=p.startsWith("/api/login")||p.startsWith("/api/register")?12:120;
  if(win.length>limit)return J({error:"rate_limited"},429);
  if(+(req.headers.get("content-length")||0)>65536)return J({error:"payload_too_large"},413);
  let body={};if(req.method==="POST"||req.method==="PUT"){const txt=await req.text();if(txt.length>65536)return J({error:"payload_too_large"},413);try{body=txt?JSON.parse(txt):{}}catch{return J({error:"invalid_json"},400)}}
  if(!body||typeof body!=="object"||Array.isArray(body))return J({error:"invalid_json"},400);
  const user=C.authUser(s,(req.headers.get("authorization")||"").replace("Bearer ",""));
  try{
   if(p==="/api/catalog"&&req.method==="GET"){const live=await REG(s.products).catch(()=>null);const src=(live&&live.length)?live:s.products;const products=C.searchCatalog({products:src},u.searchParams.get("q")||"",u.searchParams.get("cat")||"",u.searchParams.get("type")||"");return J({products,total:src.filter(x=>x.published).length,shown:products.length,tools:C.TOOLS.filter(t=>t.published),resources:C.RESOURCES.filter(r=>r.published).map(({body,...r})=>r)},200,{"cache-control":"public, max-age=60"});}
   if(p.startsWith("/api/product/")&&req.method==="GET"){const slug=p.split("/")[3];const live=await REG(s.products).catch(()=>null);const pr=((live||[]).find(x=>x.slug===slug))||s.products.find(x=>x.slug===slug&&x.published);return pr?J(pr):J({error:"not_found"},404);}
   if(p==="/api/register"&&req.method==="POST"){const r=await C.register(s,body.email,body.password,this.env.ADMIN_EMAIL);await this.save();return J(r,201);}
   if(p==="/api/login"&&req.method==="POST"){const r=await C.login(s,body.email,body.password);await this.save();return J(r);}
   if(p==="/api/me"&&req.method==="GET")return user?J({user,orders:s.orders.filter(o=>o.userId===user.id)}):J({error:"unauthorized"},401);
   if(p==="/api/cart/price"&&req.method==="POST")return J(C.priceCart(s,body.items,body.coupon));
   if(p==="/api/orders"&&req.method==="POST"){if(!user)return J({error:"unauthorized"},401);
     const o=C.createOrder(s,user,body.items,body.coupon);C.track(s,"order_created",{total:o.total});await this.save();return J(o,201);}
   if(p==="/api/pay/sandbox"&&req.method==="POST"){if(this.env.ALLOW_SANDBOX_PAYMENT!=="true")return J({error:"payment_unavailable"},403);if(!user)return J({error:"unauthorized"},401);
     const o=s.orders.find(x=>x.id===body.orderId&&x.userId===user.id);if(!o)return J({error:"not_found"},404);
     const pay=await C.sandboxPay(s,o.id);const done=await C.verifyPayment(s,pay.payload,pay.signature);
     C.track(s,"order_paid",{total:done.total});await this.save();return J(done);}
   if(p==="/api/pay/webhook"&&req.method==="POST"){const o=await C.verifyPayment(s,body.payload,body.signature);await this.save();return J({ok:true,status:o.status});}
   if(p==="/api/download-token"&&req.method==="POST"){if(!user)return J({error:"unauthorized"},401);
     return J(await C.downloadToken(s,user,body.productId));}
   if(p.startsWith("/api/download/")&&req.method==="GET"){const id=p.split("/")[3];if(!/^[a-z0-9-]+$/.test(id))return J({error:"not_found"},404);
     const ok=await C.verifyDownload(s,id,u.searchParams.get("u"),u.searchParams.get("exp"),u.searchParams.get("sig"));
     if(!ok)return J({error:"invalid_or_expired"},403);
     const pr=s.products.find(x=>x.id===id);C.track(s,"download",{id});await this.save();
     return new Response(`Digital Execution\n${pr?.name||id}\nرابط تنزيل آمن مؤقت — ملف المنتج الفعلي يُربط من R2 عند تفعيل الإنتاج.\n`,{headers:{"content-type":"text/plain; charset=utf-8","content-disposition":`attachment; filename="${id}.txt"`}});}
   if(p.startsWith("/api/resource/")&&req.method==="GET"){const r=C.RESOURCES.find(x=>x.id===p.split("/")[3]&&x.published);if(!r)return J({error:"not_found"},404);
     C.track(s,"resource_download",{id:r.id});await this.save();
     return new Response(r.body,{headers:{"content-type":"text/plain; charset=utf-8","content-disposition":`attachment; filename="${r.id}.${r.format.toLowerCase()}"`}});}
   if(p==="/api/admin"&&req.method==="GET"){if(user?.role!=="admin")return J({error:"forbidden"},403);
     return J({products:s.products,tools:s.tools,resources:s.resources,orders:s.orders,users:s.users.map(C.publicUser),
       analytics:{orders:s.orders.length,paid:s.orders.filter(o=>o.status==="paid").length,revenue:s.orders.filter(o=>o.status==="paid").reduce((a,o)=>a+o.total,0),events:s.events.slice(-50)}});}
   if(p==="/api/admin/upsert"&&req.method==="POST"){const r=C.adminUpsert(s,user,body.kind,body.item);await this.save();return J(r);}
   if(p==="/api/track"&&req.method==="POST"){C.track(s,String(body.type||"pageview").slice(0,40),{});await this.save();return J({ok:true});}
   if(p==="/sitemap.xml"&&req.method==="GET"){const urls=["/","/#free","/#prices","/tools","/resources",...s.products.map(x=>x.url)];
     return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(x=>`<url><loc>https://digital-execution.cc${x}</loc></url>`).join("")}</urlset>`,{headers:{"content-type":"application/xml"}});}
   if(p==="/robots.txt"&&req.method==="GET")return new Response("User-agent: *\nAllow: /\nSitemap: https://digital-execution.cc/sitemap.xml\n");
   if(p==="/api/health"&&req.method==="GET")return J({ok:true,products:s.products.length,tools:s.tools.length,resources:s.resources.length});
   return J({error:"not_found"},404);
  }catch(e){const known=/^(invalid_|email_exists|coupon_invalid|cart_invalid|product_not_found|order_not_found|bad_|amount_mismatch|not_entitled|forbidden)/;return J({error:known.test(e.message)?e.message:"request_failed"},400);}}}
export default{async fetch(req,env){const u=new URL(req.url);
  if(u.pathname.startsWith("/api/"))
    return env.PLATFORM.get(env.PLATFORM.idFromName("main")).fetch(req);
  if(u.pathname!=="/"&&u.pathname!=="/index.html")return fetch(req);
  return new Response(HTML,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store, no-cache, must-revalidate","x-content-type-options":"nosniff","x-frame-options":"DENY","referrer-policy":"no-referrer","permissions-policy":"camera=(), microphone=(), geolocation=()",
   "content-security-policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: https://digital-execution.cc; font-src https://digital-execution.cc"}});}};