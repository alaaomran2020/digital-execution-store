import*as C from"./core.js";
import{HTML}from"./ui.js";
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{"content-type":"application/json; charset=utf-8","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
export class PlatformDO{
 constructor(ctx,env){this.ctx=ctx;this.env=env;}
 async state(){if(!this.s){this.s=await this.ctx.storage.get("state")||C.seedState();await this.save();}return this.s;}
 async save(){await this.ctx.storage.put("state",this.s);}
 async fetch(req){const s=await this.state(),u=new URL(req.url),p=u.pathname;
  const body=req.method==="POST"||req.method==="PUT"?await req.json().catch(()=>({})):{}; 
  const user=C.authUser(s,(req.headers.get("authorization")||"").replace("Bearer ",""));
  try{
   if(p==="/api/catalog"){const products=C.searchCatalog(s,u.searchParams.get("q")||"",u.searchParams.get("cat")||"",u.searchParams.get("type")||"");return J({products,total:s.products.filter(x=>x.published).length,shown:products.length,tools:s.tools.filter(t=>t.published),resources:s.resources.filter(r=>r.published).map(({body,...r})=>r)});}
   if(p.startsWith("/api/product/")){const pr=s.products.find(x=>x.slug===p.split("/")[3]&&x.published);return pr?J(pr):J({error:"not_found"},404);}
   if(p==="/api/register"&&req.method==="POST"){const r=await C.register(s,body.email,body.password,this.env.ADMIN_EMAIL);await this.save();return J(r,201);}
   if(p==="/api/login"&&req.method==="POST"){const r=await C.login(s,body.email,body.password);await this.save();return J(r);}
   if(p==="/api/me")return user?J({user,orders:s.orders.filter(o=>o.userId===user.id)}):J({error:"unauthorized"},401);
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
   if(p.startsWith("/api/download/")){const id=p.split("/")[3];
     const ok=await C.verifyDownload(s,id,u.searchParams.get("u"),u.searchParams.get("exp"),u.searchParams.get("sig"));
     if(!ok)return J({error:"invalid_or_expired"},403);
     const pr=s.products.find(x=>x.id===id);C.track(s,"download",{id});await this.save();
     return new Response(`Digital Execution\n${pr?.name||id}\nرابط تنزيل آمن مؤقت — ملف المنتج الفعلي يُربط من R2 عند تفعيل الإنتاج.\n`,{headers:{"content-type":"text/plain; charset=utf-8","content-disposition":`attachment; filename="${id}.txt"`}});}
   if(p.startsWith("/api/resource/")){const r=s.resources.find(x=>x.id===p.split("/")[3]&&x.published);if(!r)return J({error:"not_found"},404);
     C.track(s,"resource_download",{id:r.id});await this.save();
     return new Response(r.body,{headers:{"content-type":"text/plain; charset=utf-8","content-disposition":`attachment; filename="${r.id}.${r.format.toLowerCase()}"`}});}
   if(p==="/api/admin"&&req.method==="GET"){if(user?.role!=="admin")return J({error:"forbidden"},403);
     return J({products:s.products,tools:s.tools,resources:s.resources,orders:s.orders,users:s.users.map(C.publicUser),
       analytics:{orders:s.orders.length,paid:s.orders.filter(o=>o.status==="paid").length,revenue:s.orders.filter(o=>o.status==="paid").reduce((a,o)=>a+o.total,0),events:s.events.slice(-50)}});}
   if(p==="/api/admin/upsert"&&req.method==="POST"){const r=C.adminUpsert(s,user,body.kind,body.item);await this.save();return J(r);}
   if(p==="/api/track"&&req.method==="POST"){C.track(s,String(body.type||"pageview").slice(0,40),{});await this.save();return J({ok:true});}
   if(p==="/sitemap.xml"){const urls=["/","/#free","/#prices","/tools","/resources",...s.products.map(x=>x.url)];
     return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(x=>`<url><loc>https://digital-execution.cc${x}</loc></url>`).join("")}</urlset>`,{headers:{"content-type":"application/xml"}});}
   if(p==="/robots.txt")return new Response("User-agent: *\nAllow: /\nSitemap: https://digital-execution.cc/sitemap.xml\n");
   if(p==="/api/health")return J({ok:true,products:s.products.length,tools:s.tools.length,resources:s.resources.length});
   return J({error:"not_found"},404);
  }catch(e){return J({error:e.message},400);}}}
export default{async fetch(req,env){const u=new URL(req.url);
  if(u.pathname.startsWith("/api/"))
    return env.PLATFORM.get(env.PLATFORM.idFromName(env.DO_NAME||"main")).fetch(req);
  if(u.pathname!=="/"&&u.pathname!=="/index.html")return fetch(req);
  return new Response(HTML,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store, no-cache, must-revalidate","x-content-type-options":"nosniff",
   "content-security-policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: https://digital-execution.cc; font-src https://digital-execution.cc"}});}};
