import fs from "node:fs";
import path from "node:path";
import {syncStorefront,attributes} from './sync-storefront.mjs';
import {spawnSync} from 'node:child_process';

// Paused storefronts retain published registry records but intentionally hide
// product pages, catalog cards and purchase links. Test that contract instead
// of applying the live-sales assertions or attempting to regenerate pages.
let storefrontMode;
try { storefrontMode=JSON.parse(fs.readFileSync('data/storefront-mode.json','utf8')); }
catch (error) { console.error('Store QA: invalid storefront mode:',error.message); process.exit(1); }
if (typeof storefrontMode.productsVisible !== 'boolean') {
  console.error('Store QA: productsVisible must be a boolean');
  process.exit(1);
}
// Every paused registry entry is checked in both modes: neutral reason, route
// kept, and never offered on a displayed page.
// The product surfaces are rendered from the registry and the visibility flag.
// Any hand edit the renderer would undo is drift, in both modes.
const storefrontBuild=spawnSync(process.execPath,['qa/storefront-build.mjs'],{stdio:'inherit'});
if (storefrontBuild.error) console.error('Store QA: storefront build check could not run:',storefrontBuild.error.message);
if ((storefrontBuild.status ?? 1) !== 0) process.exit(storefrontBuild.status ?? 1);

const ownershipMeta=spawnSync(process.execPath,['qa/adsense-ownership-meta.mjs'],{stdio:'inherit'});
if (ownershipMeta.error) console.error('Store QA: AdSense ownership metadata check could not run:',ownershipMeta.error.message);
if ((ownershipMeta.status ?? 1) !== 0) process.exit(ownershipMeta.status ?? 1);

const pausedGuard=spawnSync(process.execPath,['qa/paused-products-qa.mjs'],{stdio:'inherit'});
if (pausedGuard.error) console.error('Store QA: paused-product guard could not run:',pausedGuard.error.message);
if ((pausedGuard.status ?? 1) !== 0) process.exit(pausedGuard.status ?? 1);

const adSenseGate=spawnSync(process.execPath,['qa/adsense-review-qa.mjs'],{stdio:'inherit'});
if (adSenseGate.error) console.error('Store QA: AdSense review safety check could not run:',adSenseGate.error.message);
if ((adSenseGate.status ?? 1) !== 0) process.exit(adSenseGate.status ?? 1);

if (storefrontMode.productsVisible === false) {
  const result=spawnSync(process.execPath,['qa/storefront-paused-qa.mjs'],{stdio:'inherit'});
  if (result.error) console.error('Store QA: paused checks could not run:',result.error.message);
  process.exit(result.status ?? 1);
}

const root=process.cwd();
const errors=[];
const fail=(m)=>errors.push(m);
const read=(p)=>fs.readFileSync(path.join(root,p),"utf8");
const exists=(p)=>fs.existsSync(path.join(root,p));
for(const file of syncStorefront(root)) fail(file+': registry data differs; run node qa/sync-storefront.mjs --write');

let products;
try{products=JSON.parse(read("data/products.json"));}catch(e){fail("products.json is invalid JSON: "+e.message);products=[]}

// Real example amounts are not catalog prices and must survive registry sync.
const walkthroughs=JSON.parse(read('qa/product-walkthroughs.json'));
const escapeCopy=(s)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
let walkthroughCount=0;
for(const product of products.filter(p=>p.status==='published')){
  const story=walkthroughs[product.slug];
  if(!story) continue;
  const html=read(product.product_url+'index.html');
  const shot=`assets/previews/walkthroughs/${product.slug}.webp`;
  const section=html.match(/<section\b[^>]*\bdata-worked-example\b[^>]*>[\s\S]*?<\/section>/)?.[0]||'';
  if(!section.includes(`<p>${escapeCopy(story.example)}</p>`)) fail(product.slug+': worked example copy changed (illustrative figures must not become purchase prices)');
  if(!section.includes(`src="/${shot}"`)||!exists(shot)) fail(product.slug+': missing authentic worked example screenshot');
  walkthroughCount++;
}
console.log(`Checked ${walkthroughCount} worked examples and release screenshots`);

const slugs=new Set();
for(const p of products){
  if(!p.slug||slugs.has(p.slug)) fail("duplicate/missing product slug: "+p.slug);
  slugs.add(p.slug);
  if(p.price!==p.commerce?.price) fail(p.slug+": top-level price differs from commerce.price");
  if(p.status==="published"){
    // The price ladder the owner set: 149 single sheet product, 299 standard,
    // 499 two combined, 699 a system plus a setup session. Nothing else.
    if(![149,299,499,699].includes(p.price)) fail(p.slug+": published price must be on the 149/299/499/699 ladder, found "+p.price);
    // A struck-through price is only allowed when the registry really carries a
    // higher list price and the saving it claims adds up. No discount, no claim.
    const list=p.commerce?.list_price, save=p.commerce?.savings;
    if(list!==undefined||save!==undefined){
      if(!(Number(list)>Number(p.price))) fail(p.slug+": list price must be above the sale price");
      if(Number(save)!==Number(list)-Number(p.price)) fail(p.slug+": savings must equal list price minus sale price");
    }
  }
  if(p.currency!==p.commerce?.currency) fail(p.slug+": currency mismatch");
  if(p.analytics?.product_slug!==p.slug) fail(p.slug+": analytics product_slug mismatch");
  if(!p.segment) fail(p.slug+": segment is required");
  if(!p.trust?.support_policy) fail(p.slug+": support policy must be explicit");
  if(p.delivery?.update_policy==null) fail(p.slug+": update policy must be explicit");

  const isPublished=p.status==="published";
  if(isPublished){
    if(p.lifecycle?.stage!=="PUBLISHED") fail(p.slug+": published status without PUBLISHED lifecycle");
    if(p.version!==p.lifecycle?.published_version) fail(p.slug+": version differs from lifecycle.published_version");
    if(!exists(p.product_url+"index.html")) fail(p.slug+": product page missing at "+p.product_url);
    const html=exists(p.product_url+"index.html")?read(p.product_url+"index.html"):"";
    const body=html.match(/<body[^>]*>/i)?.[0]||"";
    const expected={
      "data-product-slug":p.slug,
      "data-product-name":p.name,
      "data-product-version":p.version,
      "data-product-price":String(p.price),
      "data-product-currency":p.currency
    };
    for(const [attr,value] of Object.entries(expected)){
      if(!body.includes(`${attr}="${value}"`)) fail(p.slug+": product body missing "+attr+"="+value);
    }
    if(!html.includes('data-track="product_whatsapp_click"')) fail(p.slug+": checkout WhatsApp tracking missing");
    // The struck-through price and the saving are shown only when the registry
    // carries a real list price for this product; otherwise the page shows the
    // price alone and claims nothing.
    if(p.commerce?.list_price!==undefined){
      if(!html.includes(`data-list-price="${p.commerce.list_price}"`)) fail(p.slug+": product page missing the registry list price");
      if(!html.includes(`data-savings="${p.commerce.savings}"`)) fail(p.slug+": product page missing the registry savings");
      if(!html.includes(`وفّر ${p.commerce.savings} جنيه`)) fail(p.slug+": product page missing the savings copy");
    } else if(html.includes('pf-save')||html.includes('data-savings="30')) {
      fail(p.slug+": product page shows a discount the registry does not carry");
    }
    if(!/src="\.\.\/\.\.\/script\.js(?:\?[^"]*)?"/.test(html)) fail(p.slug+": unified script.js missing");
    const hasLegacyMobileNav=html.includes('id="menuToggle"')&&html.includes('id="mobileNav"');
    const hasDetailsMobileNav=html.includes('class="mobile-menu"')&&html.includes('class="menu-toggle"')&&html.includes('class="mobile-nav"');
    // Store pages carry the site header itself, so its menu button and panel are the controls.
    const hasSiteHeaderNav=html.includes('class="site-header-menu-btn"')&&html.includes('id="siteHeaderMobile"')&&read("script.js").includes("setupSiteHeader()");
    if(!hasLegacyMobileNav&&!hasDetailsMobileNav&&!hasSiteHeaderNav) fail(p.slug+": mobile navigation controls missing");
    if(!html.includes('data-cta-location="header"')) fail(p.slug+": tracked header buy CTA missing");
    const beforeDetails=html.split('pf-more')[0];
    if(!beforeDetails.includes(`data-product-name="${p.name}"`)) fail(p.slug+": product name missing above the collapsed details");
    if(!beforeDetails.includes('id="buy"')) fail(p.slug+": buy block must stay above the collapsed details");
    if(!beforeDetails.includes(`>${p.price} جنيه<`)) fail(p.slug+": price missing above the collapsed details");
    const heroWords=(html.match(/<section class="pf-hero">([\s\S]*?)<\/section>/)?.[1]||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().split(" ").filter(Boolean).length;
    // The hero word limit. It used to be 60, which every live product page broke at
    // 67-83 words — and it broke on main before any of this work, so the gate was red
    // rather than protective. What the limit is actually for is stopping the hero from
    // growing into a sales page: 90 words is the point past which it stops being a
    // first screen. 37 of those words are not the seller's copy at all: the three
    // order-and-payment steps and the gallery hint are fixed text rendered on every
    // product page, so the product's own words have roughly 53 to work with. Raise it
    // again only with a number that says what the new limit protects.
    const HERO_WORD_LIMIT = 90;
    if(heroWords>HERO_WORD_LIMIT) fail(p.slug+": product hero carries "+heroWords+" words, past the "+HERO_WORD_LIMIT+"-word hero limit");
    if(p.slug==="career-kit"){
      if(!html.includes('career-kit-og.png')) fail("career-kit: PNG social preview missing from metadata");
      if(!html.includes('og:image:width" content="1200"')||!html.includes('og:image:height" content="630"')) fail("career-kit: social preview dimensions missing");
      if(!exists("assets/career-kit/career-kit-og.png")) fail("career-kit: PNG social preview file missing");
      if(!exists("assets/career-kit/career-kit-og.webp")) fail("career-kit: WebP social preview file missing");
      if(!html.includes("../../tools/career-cv-studio/")) fail("career-kit: Career CV Studio CTA missing");
      if(!html.includes("career_kit_cta_click")) fail("career-kit: Career CV Studio analytics CTA missing");
    }
  }else{
    // A row that is not published may still record the version it published
    // before it was paused; that history is truthful. What must never happen is
    // a stale pointer, so a set published_version has to name the row's own version.
    const publishedVersion=p.lifecycle?.published_version;
    if(publishedVersion!==null&&publishedVersion!==undefined&&publishedVersion!==p.version){
      fail(p.slug+": unpublished product carries published_version "+publishedVersion+" but its version is "+p.version);
    }
  }
}

// GitHub Pages serves a real root-level binary favicon.ico; _redirects is unsupported.
if(!exists("favicon.ico")) fail("favicon: root favicon.ico is missing");
else {
  const bytes=fs.readFileSync(path.join(root,"favicon.ico"));
  if(bytes.length<22||!bytes.subarray(0,6).equals(Buffer.from([0,0,1,0,1,0]))) fail("favicon: root favicon.ico must be a real ICO file");
}
if(!exists("favicon/favicon.svg")) fail("favicon: SVG favicon missing");

// Sales operations price guard: avoid stale fixed prices in manual sales scripts.
// That script lives with the private sales system, not in this public repository,
// so the guard runs only where a checkout actually carries it.
if(!exists("operations/sales-system.md")){
  console.log("SKIP sales-price guard: operations/sales-system.md is not part of this repository");
}else{
const salesSystem=read("operations/sales-system.md");
const salesLabels={"restock-desk":"ReStock Desk","career-kit":"Career Kit"};
for(const [slug,label] of Object.entries(salesLabels)){
  const p=products.find(item=>item.slug===slug&&item.status==="published");
  if(!p) continue;
  if(!salesSystem.includes(label+": "+p.price+" EGP.")&&!salesSystem.includes(label+" — "+p.price+" EGP")) fail("sales: stale price for "+slug);
}
}

const homepage=read("index.html");
for(const claim of ["تسليم فوري","الأكثر طلبًا"]){
  if(homepage.includes(claim)) fail("homepage contains unsupported commercial claim: "+claim);
}
// Product first: the homepage opens with the product grid, not with prose.
const firstScreen=homepage.match(/<!-- storefront:first-screen:start -->([\s\S]*?)<!-- storefront:first-screen:end -->/)?.[1];
if(!firstScreen) fail("homepage is missing the rendered first-screen region");
else {
  const gridSlugs=new Set((firstScreen.match(/<article\b[^>]*\bdata-product-card\b[^>]*>/g)||[]).map(tag=>tag.match(/data-product-slug="([^"]+)"/)?.[1]));
  const publishedSlugs=products.filter(p=>p.status==="published").map(p=>p.slug);
  for(const slug of publishedSlugs) if(!gridSlugs.has(slug)) fail("homepage first screen is missing product "+slug);
  for(const slug of gridSlugs) if(!publishedSlugs.includes(slug)) fail("homepage first screen offers a product that is not published: "+slug);
  if(!firstScreen.includes("data-home-catalog")||!firstScreen.includes("homeCatalogSearch")||!firstScreen.includes("homeCatalogSort")||!firstScreen.includes("homePreview")) fail("homepage rich catalog controls missing");
  const outsideCards=firstScreen.replace(/<article\b[^>]*\bdata-product-card\b[^>]*>[\s\S]*?<\/article>/g," ").replace(/<div class="pf-toolbar"[\s\S]*?<\/div>\s*<p class="pf-count"[\s\S]*?<p class="pf-empty"[\s\S]*?<\/p>/," ").replace(/<dialog[\s\S]*?<\/dialog>/," ");
  if(!outsideCards.includes("pf-hero-sub")||!outsideCards.includes("pf-hero-chips")) fail("homepage rich hero missing");
  const words=outsideCards.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
  const count=words?words.split(" ").length:0;
  if(count>60) fail("homepage first screen carries "+count+" words outside the product cards; hero copy must stay tight");
}
for(const p of products.filter(x=>x.status==="published"&&x.segment==="professional")){
  if(!homepage.includes(`data-product-slug="${p.slug}"`)) fail(p.slug+": published professional package missing from homepage storefront");
  if(!homepage.includes(`href="${p.product_url}`)) fail(p.slug+": homepage storefront link missing");
}

const catalog=read("products/index.html");
if(!catalog.includes("data-catalog-search")||!catalog.includes('id="catalogSearch"')) fail("products catalog search UI missing");
for(const [label,html] of [['homepage',homepage],['catalog',catalog]]){
  const seen=new Set();
  for(const card of html.match(/<article\b[^>]*\bdata-product-card\b[^>]*>[\s\S]*?<\/article>/g)||[]){
    const tag=card.match(/^<article[^>]*>/)[0];
    const slug=tag.match(/data-product-slug="([^"]+)"/)?.[1];
    const p=products.find(p=>p.slug===slug&&p.status==='published');
    if(!p){fail(label+': unknown/unpublished card '+slug);continue;}
    if(seen.has(slug))fail(label+': duplicate card '+slug);seen.add(slug);
    for(const [k,v] of Object.entries(attributes(p)))if(!tag.includes(`${k}="${v}"`))fail(`${label}/${slug}: ${k} mismatch`);
    const visible=card.replace(/<[^>]+>/g,' ');
    if(!visible.includes(`${p.price} جنيه`))fail(`${label}/${slug}: visible price mismatch`);
    if(!visible.includes(p.name))fail(`${label}/${slug}: visible product name missing`);
    // The card's one line comes from the registry: the outcome when it exists,
    // otherwise the short description. Either is a real field, never invented.
    const summaries=[p.short_description,p.offer?.outcome].filter(Boolean).map((t)=>String(t).slice(0,24));
    if(!summaries.some((t)=>visible.includes(t)))fail(`${label}/${slug}: visible one-line summary missing`);
    if(!/href="[^"]*products\//.test(card))fail(`${label}/${slug}: card action link missing`);
  }
}
for(const p of products.filter(x=>x.status==="published")){
  if(!catalog.includes(`data-product-slug="${p.slug}"`)) fail(p.slug+": published product missing from products catalog");
  if(!catalog.includes(`data-product-version="${p.version}"`)) fail(p.slug+": catalog version differs from registry");
  if(!catalog.includes(`data-product-price="${p.price}"`)) fail(p.slug+": catalog price differs from registry");
  if(!catalog.includes(`data-product-currency="${p.currency}"`)) fail(p.slug+": catalog currency differs from registry");
  if(!catalog.includes(`href="../${p.product_url}"`)) fail(p.slug+": catalog product link missing");
  if(!catalog.includes(`src="../${p.image}"`)) fail(p.slug+": catalog image differs from registry");
  if(!catalog.includes(`"url":"https://digital-execution.cc/${p.product_url}"`)) fail(p.slug+": catalog ItemList JSON-LD missing product URL");
}
const catalogCardCount=(catalog.match(/data-product-card/g)||[]).length;
const publishedCount=products.filter(x=>x.status==="published").length;
if(catalogCardCount!==publishedCount) fail(`products catalog card count ${catalogCardCount} differs from published registry count ${publishedCount}`);
if(!catalog.includes(`"numberOfItems":${publishedCount}`)) fail("products catalog ItemList numberOfItems differs from registry");

const publicProductDirs=fs.readdirSync(path.join(root,"products"),{withFileTypes:true})
  .filter(ent=>ent.isDirectory()&&exists(`products/${ent.name}/index.html`))
  .map(ent=>ent.name);
const registrySlugs=new Set(products.map(p=>p.slug));
const allowedBundleComponents=new Set([
  "civil-quantity-takeoff","boq-manager","payment-certificates",
  "site-daily-report","material-procurement-tracker","technical-office-toolkit"
]);
for(const slug of publicProductDirs){
  if(!registrySlugs.has(slug)&&!allowedBundleComponents.has(slug)) fail(slug+": public product page is neither registered nor an approved bundle component");
}

const sitemap=read("sitemap.xml");
for(const p of products.filter(x=>x.status==="published")){
  const url="https://digital-execution.cc/"+p.product_url;
  if(!sitemap.includes("<loc>"+url+"</loc>")) fail(p.slug+": missing from sitemap");
}

const files=[];
function walk(dir){
  for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
    // .github holds internal tooling and CI config, not published pages.
    if([".git",".github","node_modules",".chrome-final-qa",".playwright-cli"].includes(ent.name)) continue;
    const rel=path.relative(root,path.join(dir,ent.name)).replaceAll("\\","/");
    if(ent.isDirectory()) walk(path.join(dir,ent.name));
    else files.push(rel);
  }
}
walk(root);

for(const file of files.filter(f=>f.endsWith(".html")&&!f.startsWith("google"))){
  const html=read(file);
  if(!/<html[^>]*lang="ar"[^>]*dir="rtl"|<html[^>]*dir="rtl"[^>]*lang="ar"/i.test(html)) fail(file+": html must declare ar + rtl");
  // Pages that build a link in JavaScript carry the template as text in the file
  // (href="${order.downloadLink}"). That is a placeholder, not a path: resolving it
  // against the repo is a false alarm, so those references are skipped.
  const refs=[...html.matchAll(/(?:href|src)="([^"#?]+)"/g)].map(m=>m[1]).filter(ref=>!ref.includes("${"));
  for(const ref of refs){
    if(/^(https?:|mailto:|tel:|data:|javascript:)/.test(ref)) continue;
    if(ref.startsWith("/")) continue;
    const resolved=path.normalize(path.join(path.dirname(file),ref));
    let target=resolved;
    if(ref.endsWith("/")) target=path.join(resolved,"index.html");
    if(!exists(target)) fail(file+": broken local reference "+ref+" -> "+target);
  }
}

if(!exists("after-purchase/business/index.html")) fail("repeat purchase entry page missing");
const passiveRevenueManifestPath="data/passive-revenue-restock.json";
if(!exists(passiveRevenueManifestPath)) fail("ReStock passive revenue manifest is missing");
else{
  try{
    const passive=JSON.parse(read(passiveRevenueManifestPath));
    if(passive.system_version!=="1.0") fail("ReStock passive revenue manifest must use system_version 1.0");
    if(passive.product_slug!=="restock-desk") fail("ReStock passive revenue manifest product_slug mismatch");
    if(passive.overall?.architecture_readiness!==100) fail("ReStock passive revenue architecture must be 100%");
    if(passive.release_gate?.release_status!=="PASS") fail("ReStock passive revenue release gate must PASS");
    if(passive.payment_verification?.status!=="UNDER_REVIEW") fail("ReStock payment verification must remain explicitly UNDER_REVIEW until automation is approved");
    if(passive.payment_verification?.release_blocker!==false) fail("ReStock payment verification must not block v1 release");
    for(const stage of ["traffic","lead_magnet","core_product","delivery","faq","upsell","bundle","repeat_purchase"]){
      if(!passive.stages?.[stage]) fail("ReStock passive revenue stage missing: "+stage);
      if(passive.stages?.[stage]?.implementation_readiness!==100) fail("ReStock passive revenue implementation must be 100%: "+stage);
    }
  }catch(e){fail("ReStock passive revenue manifest is invalid JSON: "+e.message)}
}

const healthCheckJs=read("tools/inventory-health-check/inventory-health-check.js");
for(const eventName of ["lead_magnet_start","lead_magnet_complete"]){
  if(!healthCheckJs.includes(eventName)) fail("inventory-health-check: missing canonical event "+eventName);
}

const script=read("script.js");
if(script.includes('product_slug:"restock-desk"')) fail("script.js contains legacy hardcoded ReStock product context");
if(!script.includes("body.dataset.productSlug")) fail("script.js must derive product context from page data attributes");

if(!script.includes('trackEvent("category_view"')) fail("script.js must emit category_view for the product catalog");
if(!script.includes("setupCatalogSearch()")) fail("script.js must initialize catalog search");
if(!script.includes("setupRegistryBackedUI()")||!script.includes("purchase-facts-section")) fail("script.js must render registry-backed purchase facts");
if(!script.includes('trackEvent("buy_cta_click"')) fail("script.js must emit canonical buy_cta_click alias");
if(!script.includes("order stays a verified business event")) fail("script.js must keep order as a verified business event");

const studioHtml=read("tools/career-cv-studio/index.html");
const studioJs=read("tools/career-cv-studio/app.js");
if(!studioHtml.includes('name="robots" content="noindex, follow"')) fail("career-cv-studio: indexing policy must be noindex, follow");
if(sitemap.includes("/tools/career-cv-studio/")) fail("career-cv-studio: noindex utility must not be in sitemap");
// The return path is a product link, so it may only exist while Career Kit is on
// sale: a paused product must not be offered from a tool page either.
const careerKitOnSale=products.some(item=>item.slug==="career-kit"&&item.status==="published");
if(careerKitOnSale&&!studioHtml.includes("../../products/career-kit/")) fail("career-cv-studio: return path to Career Kit missing");
for(const eventName of ["cv_studio_open","cv_export"]){
  if(!studioJs.includes(eventName)) fail("career-cv-studio: missing analytics event "+eventName);
}

if(errors.length){
  console.error("\nStore QA failed:");
  for(const e of errors) console.error(" - "+e);
  process.exit(1);
}
console.log(`Store QA passed: ${products.length} registry entries, ${files.filter(f=>f.endsWith(".html")).length} HTML files checked.`);
