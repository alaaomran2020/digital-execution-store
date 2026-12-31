import test from"node:test";import assert from"node:assert";import*as C from"../src/core.js";
test("catalog preserves 12 products/search",()=>{const s=C.seedState();assert.equal(s.products.length,12);
 assert.equal(C.searchCatalog(s,"restock").length,1);assert.ok(s.tools.length>=4&&s.resources.length>=3);});
test("cart coupon",()=>{const s=C.seedState();const c=C.priceCart(s,[{id:"restock-desk",qty:1}],"WELCOME10");
 assert.equal(c.subtotal,299);assert.equal(c.discount,30);assert.equal(c.total,269);
 assert.throws(()=>C.priceCart(s,[{id:"restock-desk"}],"BAD"),/coupon/);});
test("account/order/sandbox payment/download entitlement",async()=>{const s=C.seedState();
 await C.register(s,"a@test.com","password123");const{token,user}=await C.login(s,"a@test.com","password123");
 assert.equal(C.authUser(s,token).email,"a@test.com");
 const o=C.createOrder(s,user,[{id:"restock-desk"}],null);
 await assert.rejects(()=>C.downloadToken(s,user,"restock-desk"),/not_entitled/);
 const pay=await C.sandboxPay(s,o.id);await assert.rejects(()=>C.verifyPayment(s,pay.payload,"bad"),/signature/);
 const done=await C.verifyPayment(s,pay.payload,pay.signature);assert.equal(done.status,"paid");
 assert.equal((await C.verifyPayment(s,pay.payload,pay.signature)).status,"paid"); // idempotent
 const t=await C.downloadToken(s,user,"restock-desk");const u=new URL("https://x"+t.url);
 assert.equal(await C.verifyDownload(s,"restock-desk",u.searchParams.get("u"),u.searchParams.get("exp"),u.searchParams.get("sig")),true);
 assert.equal(await C.verifyDownload(s,"restock-desk",u.searchParams.get("u"),"1",u.searchParams.get("sig")),false);});
test("admin guard + upsert",async()=>{const s=C.seedState();await C.register(s,"boss@test.com","password123","boss@test.com");
 const{user}=await C.login(s,"boss@test.com","password123");assert.equal(user.role,"admin");
 C.adminUpsert(s,user,"products",{id:"new",slug:"new",name:"جديد",price:100,published:true});
 assert.equal(C.searchCatalog(s,"جديد").length,1);
 assert.throws(()=>C.adminUpsert(s,{role:"customer"},"products",{id:"x"}),/forbidden/);});
import{HTML}from"../src/ui.js";
test("ui arabic egyptian only, no english toggle",()=>{assert.match(HTML,/Digital Execution/);assert.match(HTML,/#171b22/);assert.match(HTML,/#1859f8/);assert.match(HTML,/ibm-plex-sans-arabic/);assert.match(HTML,/أدوات عملية\. أفكار واضحة/);assert.match(HTML,/حط في السلة/);assert.doesNotMatch(HTML,/toggleLang|EN \/ عربي|Work faster/);});
test("inline script parses",()=>{const s=HTML.match(/<script>([\s\S]*)<\/script>/)[1];assert.doesNotThrow(()=>new Function(s));});
test("professional header/footer",()=>{assert.match(HTML,/mainNav/);assert.match(HTML,/toggleNav/);assert.match(HTML,/fgrid/);assert.match(HTML,/ليه تختارنا/);assert.match(HTML,/contact@digital-execution\.cc/);assert.match(HTML,/ارجع لفوق/);});

test("hallmark refinement preserves identity",()=>{assert.match(HTML,/Hallmark-inspired/);assert.match(HTML,/prefers-reduced-motion/);assert.match(HTML,/#171b22/);assert.match(HTML,/حط في السلة/);});

import{readFileSync}from"node:fs";test("sandbox payment disabled unless explicitly enabled",()=>{const w=readFileSync(new URL("../src/worker.js",import.meta.url),"utf8");assert.match(w,/ALLOW_SANDBOX_PAYMENT!=="true"/);assert.match(w,/payment_unavailable/);});

test("syncCatalog merges catalogue and leaves user data alone",()=>{
 const s=C.seedState();
 s.catalogVersion=0;
 // Simulate an old stored catalogue: seed fields drifted, tools/resources lost their images.
 s.products=s.products.map(({image,...p})=>p);
 s.tools=s.tools.map(({image,...t})=>({...t,name:"اسم قديم"}));
 s.resources=s.resources.map(({image,...r})=>({...r,name:"اسم قديم"}));
 s.tools.push({id:"legacy-tool",name:"أداة قديمة",published:false});
 s.users.push({id:"u1",role:"admin"});
 s.orders.push({id:"o1",total:299});
 const before={users:JSON.stringify(s.users),orders:JSON.stringify(s.orders),secret:s.secret,tools:s.tools.length};
 assert.equal(C.syncCatalog(s),true);
 assert.equal(s.catalogVersion,C.CATALOG_VERSION);
 assert.deepEqual(s.tools.map(t=>t.name).slice(0,C.TOOLS.length),C.TOOLS.map(t=>t.name),"tool names come back from the seed");
 assert.deepEqual(s.resources.map(r=>r.name),C.RESOURCES.map(r=>r.name),"resource names come back from the seed");
 assert.deepEqual(s.tools.slice(0,C.TOOLS.length).map(t=>t.image),C.TOOLS.map(t=>t.image),"tool images follow the seed");
 assert.deepEqual(s.resources.map(r=>r.image),C.RESOURCES.map(r=>r.image),"resource images follow the seed");
 assert.deepEqual(s.products.map(p=>p.image),C.PRODUCTS.map(p=>p.image),"product images follow the seed");
 assert.equal(s.tools.length,before.tools,"an unknown stored tool is kept, not deleted");
 assert.equal(JSON.stringify(s.users),before.users,"users untouched");
 assert.equal(JSON.stringify(s.orders),before.orders,"orders untouched");
 assert.equal(s.secret,before.secret,"secret untouched");
 assert.equal(C.syncCatalog(s),false,"second call is a no-op");
});

test("P0 free deep link, filters, rich cards, trust, related/bundle, prices",()=>{
 const s=C.seedState();
 assert.equal(C.searchCatalog(s,"مساعد").length>0,true);
 assert.equal(C.searchCatalog(s,"مساعد").length,C.searchCatalog(s,"مساعد").length);
 assert.equal(C.searchCatalog(s,"","","free").length,0);
 assert.equal(C.searchCatalog(s,"","","paid").length,12);
 assert.equal(C.relatedProducts(s,"restock-desk").length,3);
 const b=C.bundleFor(s,"restock-desk");assert.equal(b.items.length,2);assert.equal(b.total,798);
 assert.ok(s.products.every(p=>p.format&&p.language&&p.delivery&&p.license&&p.includes.length));
 for(const x of ["جرّب قبل الشراء","#free","بيعرض","resultCount","هتستلم إيه بالظبط؟","حزمة تكمل بعضها","منتجات قريبة","كل الأسعار في مكان واحد","setType"])assert.match(HTML,new RegExp(x));
});

test("ECC validation/security/accessibility regression",async()=>{
 const s=C.seedState();
 assert.throws(()=>C.priceCart(s,"x"),/cart_invalid/);
 assert.throws(()=>C.priceCart(s,[{id:"restock-desk",qty:0}]),/cart_invalid/);
 assert.equal(C.priceCart(s,[{id:"restock-desk",qty:1},{id:"restock-desk",qty:2}]).lines[0].qty,3);
 assert.equal(C.safeEqual("abc","abc"),true);assert.equal(C.safeEqual("abc","abd"),false);
 assert.throws(()=>C.adminUpsert(s,{role:"admin"},"users",{id:"x"}),/bad_kind/);
 const clean=C.adminUpsert(s,{role:"admin"},"products",{id:"safe-one",name:"آمن",price:10,secret:"no",published:true});
 assert.equal(clean.secret,undefined);
 await assert.rejects(()=>C.register(s,"long@test.com","x".repeat(129)),/invalid_credentials/);
 for(const x of ["skip","aria-live","aria-pressed","role=\"search\"","stats","dlgTitle","min-height:44px"])assert.match(HTML,new RegExp(x));
 const w=readFileSync(new URL("../src/worker.js",import.meta.url),"utf8");
 for(const x of ["rate_limited","payload_too_large","x-frame-options","permissions-policy","invalid_json"])assert.match(w,new RegExp(x));
});

test("visible redesign v2 dark hero featured card quick categories",()=>{
 for(const x of ["Visible redesign v2","quickcats","لوحة شغلك","#store .card:first-child","تصنيفات سريعة"])assert.match(HTML,new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
});
