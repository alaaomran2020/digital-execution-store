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
test("ui arabic egyptian only, no english toggle",()=>{assert.match(HTML,/Digital Execution/);assert.match(HTML,/#fbf7f0/);assert.match(HTML,/#a84a26/);assert.match(HTML,/alexandria-arabic-700/);assert.match(HTML,/أدوات عملية\. أفكار واضحة/);assert.match(HTML,/حط في السلة/);assert.doesNotMatch(HTML,/toggleLang|EN \/ عربي|Work faster/);});
test("inline script parses",()=>{const s=HTML.match(/<script>([\s\S]*)<\/script>/)[1];assert.doesNotThrow(()=>new Function(s));});
test("professional header/footer",()=>{assert.match(HTML,/mainNav/);assert.match(HTML,/toggleNav/);assert.match(HTML,/fgrid/);assert.match(HTML,/ليه تختارنا/);assert.match(HTML,/contact@digital-execution\.cc/);assert.match(HTML,/ارجع لفوق/);});

test("hallmark refinement preserves identity",()=>{assert.match(HTML,/Hallmark-inspired/);assert.match(HTML,/prefers-reduced-motion/);assert.match(HTML,/#fbf7f0/);assert.match(HTML,/حط في السلة/);});

import{readFileSync}from"node:fs";test("sandbox payment disabled unless explicitly enabled",()=>{const w=readFileSync(new URL("../src/worker.js",import.meta.url),"utf8");assert.match(w,/ALLOW_SANDBOX_PAYMENT!=="true"/);assert.match(w,/payment_unavailable/);});

test("P0 free deep link, filters, rich cards, trust, related/bundle, prices",()=>{
 const s=C.seedState();
 assert.equal(C.searchCatalog(s,"مساعد").length>0,true);
 assert.equal(C.searchCatalog(s,"مساعد").length,C.searchCatalog(s,"مساعد").length);
 assert.equal(C.searchCatalog(s,"","","free").length,0);
 assert.equal(C.searchCatalog(s,"","","paid").length,12);
 assert.equal(C.relatedProducts(s,"restock-desk").length,3);
 const b=C.bundleFor(s,"restock-desk");assert.equal(b.items.length,2);assert.equal(b.total,798);
 assert.ok(s.products.every(p=>p.format&&p.language&&p.delivery&&p.license&&p.includes.length));
 for(const x of ["جرّب قبل الشراء","#free","بيعرض","resultCount","هتستلم إيه بالظبط؟","منتجات قريبة","كل الأسعار في مكان واحد","setType"])assert.match(HTML,new RegExp(x));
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
 for(const x of ["skip","aria-live","aria-pressed","role=\"search\"","quality","dlgTitle","min-height:44px"])assert.match(HTML,new RegExp(x));
 const w=readFileSync(new URL("../src/worker.js",import.meta.url),"utf8");
 for(const x of ["rate_limited","payload_too_large","x-frame-options","permissions-policy","invalid_json"])assert.match(w,new RegExp(x));
});

test("visible redesign v2 dark hero featured card quick categories",()=>{
 for(const x of ["Visible redesign v2","quickcats","لوحة شغلك","#store .card:first-child","تصنيفات سريعة"])assert.match(HTML,new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
});
test("catalog v5 redesign covers, prices, sync preserves orders",()=>{
 assert.equal(C.CATALOG_VERSION,5);
 const s=C.seedState();assert.equal(s.products.length,12);
 assert.equal(s.products.filter(p=>p.price===299).length,11);
 assert.equal(s.products.find(p=>p.id==="business-os-unified").price,499);
 const social=s.products.find(p=>p.id==="social-seller-ecommerce-os");
 assert.equal(social.version,"4.3.0");assert.match(social.image,/assets\/opt\/social-seller-ecommerce-os-1200x750-/);
 assert.equal(s.products.filter(p=>p.image.startsWith("assets/opt/")&&p.image.endsWith(".png")).length,10);
 for(const id of ["accountant-professional-toolkit","civil-engineer-toolkit"])
  assert.match(s.products.find(p=>p.id===id).image,/^assets\/social\/.*\.webp$/);
 const old=C.seedState();old.catalogVersion=4;old.orders=[{id:"keep"}];old.users=[{id:"u1"}];
 old.products.find(p=>p.id==="social-seller-ecommerce-os").version="6.1.0";
 assert.equal(C.syncCatalog(old),true);
 assert.equal(old.catalogVersion,5);assert.deepEqual(old.orders,[{id:"keep"}]);assert.deepEqual(old.users,[{id:"u1"}]);
 assert.equal(old.products.find(p=>p.id==="social-seller-ecommerce-os").version,"4.3.0");
 assert.equal(C.syncCatalog(old),false);});

test("phase2 package map: 11 packages, restock manual",()=>{
 const s=C.seedState();
 assert.equal(s.products.filter(p=>C.packageKeyFor(p)).length,11);
 assert.equal(C.packageKeyFor(s.products.find(p=>p.id==="restock-desk")),null);
 assert.equal(C.packageKeyFor(s.products.find(p=>p.id==="social-seller-ecommerce-os")),
  "social-seller-ecommerce-os/4.3.0/package.zip");});

test("phase2 manual confirm mints delivery, idempotent, secure",async()=>{
 const s=C.seedState();
 await C.register(s,"boss@test.com","password123","boss@test.com");
 await C.register(s,"buyer@test.com","password123");
 const boss=(await C.login(s,"boss@test.com","password123")).user;
 const buyer=(await C.login(s,"buyer@test.com","password123")).user;
 const o=C.createOrder(s,buyer,[{id:"lawyer-professional-toolkit"}],null);
 const o2=C.createOrder(s,buyer,[{id:"teacher-professional-toolkit"}],null);
 // unconfirmed: no delivery anywhere
 assert.equal((s.deliveries||[]).length,0);
 assert.equal(JSON.stringify(o).includes("/delivery/"),false);
 await assert.rejects(()=>C.confirmManualPayment(s,buyer,o.id,{}),/forbidden/);
 await assert.rejects(()=>C.confirmManualPayment(s,boss,o.id,{phone:"123"}),/invalid_phone/);
 const r=await C.confirmManualPayment(s,boss,o.id,{phone:"01012345678"});
 assert.equal(r.order.status,"paid");assert.match(r.url,/^\/delivery\//);
 assert.equal(JSON.stringify(s.deliveries).includes(r.url.split("/")[2]),false); // token never stored
 const token=r.url.split("/")[2];
 const st=await C.deliveryStatus(s,token);
 assert.equal(st.status,"active");assert.equal(st.items[0].downloadable,true);
 assert.equal(JSON.stringify(st).includes("package.zip"),false);
 assert.equal(JSON.stringify(st).includes("buyer@test.com"),false);
 const v=await C.verifyDeliveryDownload(s,token,"lawyer-professional-toolkit");
 assert.equal(v.key,"lawyer-professional-toolkit/1.3.0/package.zip");
 // tampered + other order's product rejected
 assert.equal((await C.verifyDeliveryDownload(s,token+"x","lawyer-professional-toolkit")).error,"invalid");
 assert.equal((await C.verifyDeliveryDownload(s,token,"teacher-professional-toolkit")).error,"invalid");
 assert.equal((await C.deliveryStatus(s,"nope")).status,"invalid");
 // idempotent confirm: same delivery, no second link
 const again=await C.confirmManualPayment(s,boss,o.id,{});
 assert.equal(again.idempotent,true);assert.equal(again.url,null);
 assert.equal(again.delivery.id,r.delivery.id);assert.equal(s.deliveries.length,1);
 // whatsapp link built, nothing sent
 assert.match(C.whatsappDeliveryUrl(o.phone,"https://digital-execution.cc",r.url,o.invoice),
  /^https:\/\/wa\.me\/201012345678\?text=/);
 // expired -> gone; revoke -> gone; reissue replaces
 assert.equal((await C.deliveryStatus(s,token,r.delivery.exp+1)).status,"gone");
 assert.equal((await C.verifyDeliveryDownload(s,token,"lawyer-professional-toolkit",r.delivery.exp+1)).error,"gone");
 const r2=await C.reissueDelivery(s,boss,o.id,{});
 assert.notEqual(r2.url,r.url);
 assert.equal((await C.deliveryStatus(s,token)).status,"gone");
 C.revokeDelivery(s,boss,o.id);
 assert.equal((await C.deliveryStatus(s,r2.url.split("/")[2])).status,"gone");
 // restock: paid but no package
 const o3=C.createOrder(s,buyer,[{id:"restock-desk"}],null);
 const r3=await C.confirmManualPayment(s,boss,o3.id,{});
 assert.equal((await C.verifyDeliveryDownload(s,r3.url.split("/")[2],"restock-desk")).error,"no_package");
 assert.equal((await C.deliveryStatus(s,r3.url.split("/")[2])).items[0].downloadable,false);});

test("phase2 worker serves R2, 410 gone, no placeholder",()=>{
 const w=readFileSync(new URL("../src/worker.js",import.meta.url),"utf8");
 for(const x of ["PAID_DELIVERY","/api/admin/confirm","410","delivery_unavailable","/delivery/"])
  assert.match(w,new RegExp(x.replace("/","\\/")));
 assert.doesNotMatch(w,/يُربط من R2 عند تفعيل/);
 const t=readFileSync(new URL("../wrangler.toml",import.meta.url),"utf8");
 assert.match(t,/r2_buckets/);assert.match(t,/digital-execution-paid-delivery/);});

test("phase3 funnel counts steps/products/sources, bots excluded, retention",()=>{
 const s=C.seedState();const now=Date.UTC(2027,0,2,10,0); // 12:00 Cairo
 assert.equal(C.cairoDay(now),"2027-01-02");
 assert.equal(C.countFunnel(s,"visit",{source:"https://www.facebook.com/groups/123?x=1",now}),true);
 assert.equal(C.countFunnel(s,"visit",{source:"facebook",now}),true);
 assert.equal(C.countFunnel(s,"visit",{source:"https://digital-execution.cc/products",now}),true);
 assert.equal(C.countFunnel(s,"visit",{bot:true,now}),false);
 assert.equal(C.isBotUA("Googlebot/2.1"),true);assert.equal(C.isBotUA("Mozilla/5.0"),false);
 C.countFunnel(s,"product_view",{productId:"lawyer-professional-toolkit",now});
 C.countFunnel(s,"product_view",{productId:"not-a-product",now});
 C.countFunnel(s,"add_to_cart",{productId:"lawyer-professional-toolkit",now});
 C.countFunnel(s,"checkout_start",{now});
 C.countFunnel(s,"order_created",{productId:"lawyer-professional-toolkit",now});
 C.countFunnel(s,"payment_confirmed",{now});
 C.countFunnel(s,"delivery_download",{now});
 assert.equal(C.countFunnel(s,"bogus_step",{now}),false);
 const r=C.funnelReport(s,7,now);
 assert.equal(r.hasData,true);
 assert.deepEqual(r.funnel.map(x=>x.count),[3,2,1,1,1,1,1]);
 assert.equal(r.funnel[1].conversion,66.7);
 assert.equal(r.topViewed[0].id,"lawyer-professional-toolkit");
 assert.equal(r.topOrdered[0].count,1);
 assert.deepEqual(r.sources,[{source:"facebook.com",count:1},{source:"facebook",count:1},{source:"direct",count:1}]);
 // retention: bucket older than 90 days pruned on next count
 s.funnel["2026-09-01"]={steps:{visit:5},products:{},sources:{}};
 C.countFunnel(s,"visit",{now});
 assert.equal(s.funnel["2026-09-01"],undefined);
 // empty state honest
 const empty=C.funnelReport(C.seedState(),30,now);
 assert.equal(empty.hasData,false);assert.ok(empty.funnel.every(x=>x.count===0&&x.conversion===null));});

test("phase3 privacy: no identity stored, legacy events purged, no external trackers",()=>{
 const s=C.seedState();s.events=[{type:"pageview",meta:{},at:1}];
 C.track(s,"pageview",{source:"https://example.com/a?email=x@y.com",id:"restock-desk"});
 const stored=JSON.stringify(s.funnel);
 for(const bad of ["x@y.com","example.com/a","user-agent","cookie","visitor","203.0.113.9"])
  assert.equal(stored.includes(bad),false,bad);
 assert.equal(s.events,undefined);
 const w=readFileSync(new URL("../src/worker.js",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../src/ui.js",import.meta.url),"utf8");
 for(const src of [w,ui])
  assert.doesNotMatch(src,/googletagmanager|google-analytics|gtag\(|fbq\(|connect\.facebook|metricool/i);
 assert.match(w,/clientSteps/);assert.match(w,/isBotUA/);assert.match(w,/funnelReport\(s,7\)/);
 assert.match(ui,/لا بيانات بعد/);assert.match(ui,/قمع الطلب/);assert.match(ui,/trackF\('product_view'/);});

test("phase4 selling details: audience, honest delivery, FAQ, manual checkout",()=>{
 const s=C.seedState();
 assert.ok(s.products.every(p=>p.audience&&p.audience.length>10));
 assert.equal(s.products.filter(p=>p.trial).length,1);
 assert.equal(s.products.find(p=>p.id==="restock-desk").trial,"https://restock-desk.pages.dev");
 assert.match(s.products.find(p=>p.id==="restock-desk").delivery,/يدوي/);
 assert.ok(s.products.filter(p=>p.id!=="restock-desk").every(p=>/رابط تحميل/.test(p.delivery)));
 for(const x of ["لمن المنتج ده؟","إزاي تشتري وتستلم؟","أسئلة بتتكرر","فيه اشتراك شهري؟","مفيش وعد بتحديثات مدى الحياة",
  "01011673107","wa.me/201011673107","طلبك اتسجل","buybar","pcover","صفحة المنتج الكاملة","جرّب النسخة التجريبية"])
  assert.ok(HTML.includes(x),x);
 for(const bad of ["الأكثر طلبًا","تحديثات مجانية","مدى الحياة مجانًا"])assert.equal(HTML.includes(bad),false,bad);
 assert.equal(s.products.filter(p=>p.price===299).length,11);
 assert.equal(s.products.find(p=>p.id==="business-os-unified").price,499);});

test("phase5 campaign links: measured source per channel+product, admin generator",()=>{
 assert.equal(C.CAMPAIGN_CHANNELS.length,4);
 for(const p of C.PRODUCTS)for(const c of C.CAMPAIGN_CHANNELS){
  const u=new URL(C.campaignLink(p,c.id));
  assert.equal(u.origin,"https://digital-execution.cc");
  assert.equal(u.searchParams.get("utm_source"),c.id+"-"+p.slug);
  assert.equal(u.searchParams.get("utm_campaign"),p.slug);}
 assert.equal(C.campaignLink("restock-desk","facebook"),
  "https://digital-execution.cc/?utm_source=facebook-restock-desk&utm_medium=campaign&utm_campaign=restock-desk#store");
 assert.equal(C.campaignLink("nope","facebook"),null);
 assert.equal(C.campaignLink("restock-desk","tiktok"),null);
 // the measured source survives funnel cleaning and shows in the report
 const s=C.seedState(),now=Date.UTC(2027,0,2,10,0);
 C.countFunnel(s,"visit",{source:"groups-restock-desk",now});
 C.countFunnel(s,"product_view",{productId:"restock-desk",now});
 const r=C.funnelReport(s,7,now);
 assert.deepEqual(r.sources,[{source:"groups-restock-desk",count:1}]);
 assert.equal(r.topViewed[0].id,"restock-desk");
 for(const x of ["مولّد روابط الحملة المقاسة","campGen","campCopy","انسخ الرابط","utm_campaign"])
  assert.ok(HTML.includes(x),x);});
