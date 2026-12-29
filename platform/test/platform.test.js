import test from"node:test";import assert from"node:assert";import*as C from"../src/core.js";
test("catalog preserves 10 products/search",()=>{const s=C.seedState();assert.equal(s.products.length,10);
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
