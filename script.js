const STORE_CONTEXT={phone:"01011673107",whatsapp:"201011673107",brand:"Digital Execution"};
const body=document.body;
const pageType=body.dataset.page||"unknown";
const GUIDE_CONTEXT=pageType==="guide"?{guide_slug:body.dataset.guideSlug||"",product_slug:body.dataset.guideProduct||""}:null;
const PRODUCT_CONTEXT=pageType==="product"?{
  product_slug:body.dataset.productSlug||"",
  product_name:body.dataset.productName||"",
  version:body.dataset.productVersion||"",
  price:Number(body.dataset.productPrice||0),
  currency:body.dataset.productCurrency||"EGP"
}:null;

/* Funnel events are forwarded to the measurement layer in
   /assets/analytics/measure.js. It decides what may leave the browser: with
   /data/analytics-config.json as committed, nothing does. The import is dynamic
   so a browser that cannot load the module still runs every other function here,
   and events fired before it resolves wait in a short buffer instead of being lost. */
const pendingAnalyticsEvents=[];
let analyticsEmit=null;
import("/assets/analytics/measure.js").then((module)=>{
  analyticsEmit=module.emit;
  for(const event of pendingAnalyticsEvents.splice(0)) analyticsEmit(event);
}).catch(()=>{});

const FIRST_LANDING_KEY="de:first_landing_path";
const CURRENT_URL=new URL(window.location.href);
const LANDING_PATH=sessionStorage.getItem(FIRST_LANDING_KEY)||CURRENT_URL.pathname;
if(!sessionStorage.getItem(FIRST_LANDING_KEY)) sessionStorage.setItem(FIRST_LANDING_KEY,LANDING_PATH);
const ATTRIBUTION_CONTEXT={
  path:CURRENT_URL.pathname,
  landing_path:LANDING_PATH,
  referrer:document.referrer||"",
  utm_source:CURRENT_URL.searchParams.get("utm_source")||"",
  utm_medium:CURRENT_URL.searchParams.get("utm_medium")||"",
  utm_campaign:CURRENT_URL.searchParams.get("utm_campaign")||""
};

const FUNNEL_STAGE_BY_EVENT={
  guide_view:"awareness",
  guide_product_click:"consideration",
  product_view:"product_view",
  lead_magnet_click:"lead_magnet",
  health_check_click:"lead_magnet",
  demo_click:"consideration",
  buy_intent_click:"purchase_intent",
  buy_cta_click:"purchase_intent",
  product_whatsapp_click:"conversation",
  copy_payment_number:"payment_intent",
  qualified_lead:"qualified_lead",
  order:"sale",
  upsell_view:"upsell",
  upsell_click:"upsell_intent",
  bundle_view:"bundle",
  bundle_click:"bundle_intent"
};

const EVENT_STORAGE_KEY="de:production-events:v1";
const EVENT_STORAGE_LIMIT=500;
const EVENT_SESSION_KEY="de:event-session-id";

function getEventSessionId(){
  let id=sessionStorage.getItem(EVENT_SESSION_KEY);
  if(!id){
    id=(globalThis.crypto?.randomUUID?.()||("session-"+Date.now()+"-"+Math.random().toString(36).slice(2)));
    sessionStorage.setItem(EVENT_SESSION_KEY,id);
  }
  return id;
}

function readStoredEvents(){
  try{
    const parsed=JSON.parse(localStorage.getItem(EVENT_STORAGE_KEY)||"[]");
    return Array.isArray(parsed)?parsed:[];
  }catch{return[]}
}

function persistEvent(detail){
  try{
    const events=readStoredEvents();
    events.push(detail);
    localStorage.setItem(EVENT_STORAGE_KEY,JSON.stringify(events.slice(-EVENT_STORAGE_LIMIT)));
  }catch{}
}

function csvEscape(value){
  const s=String(value??"");
  return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}

function exportStoredEvents(){
  const events=readStoredEvents();
  const headers=["timestamp","event","funnel_stage","session_id","path","landing_path","source","product_slug","cta_location","label","referrer","utm_source","utm_medium","utm_campaign"];
  const rows=[headers.join(","),...events.map(e=>headers.map(h=>csvEscape(e[h])).join(","))];
  const blob=new Blob([rows.join("\n")],{type:"text/csv;charset=utf-8"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download="digital-execution-production-events-"+new Date().toISOString().slice(0,10)+".csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

window.DigitalExecutionAnalytics={
  storageKey:EVENT_STORAGE_KEY,
  getEvents:()=>readStoredEvents().map(e=>({...e})),
  exportEvents:exportStoredEvents,
  clearEvents:()=>localStorage.removeItem(EVENT_STORAGE_KEY),
};

function trackEvent(eventName,metadata={}){
  const detail={
    timestamp:new Date().toISOString(),
    event:eventName,
    funnel_stage:metadata.funnel_stage||FUNNEL_STAGE_BY_EVENT[eventName]||"",
    session_id:getEventSessionId(),
    event_id:(globalThis.crypto?.randomUUID?.()||("event-"+Date.now()+"-"+Math.random().toString(36).slice(2))),
    user_agent:navigator.userAgent||"",
    ...ATTRIBUTION_CONTEXT,
    ...metadata
  };
  persistEvent(detail);
  window.dataLayer=window.dataLayer||[];
  window.dataLayer.push(detail);
  window.dispatchEvent(new CustomEvent("digital-execution:event",{detail}));
  if(analyticsEmit) analyticsEmit(detail);
  else if(pendingAnalyticsEvents.length<50) pendingAnalyticsEvents.push(detail);
}

function productMetadataFrom(element){
  if(PRODUCT_CONTEXT?.product_slug) return PRODUCT_CONTEXT;
  const slug=element?.dataset?.productSlug;
  return slug?{product_slug:slug}:{};
}

// Real download counts, only where a real counter exists.
// The page emits <meta name="store-stats"> only when a backend is switched on
// (data/storefront-mode.json -> commerceBackend). Without it nothing is fetched,
// nothing fails, and no number is shown: a product with no data keeps its trust
// signals. The number comes from /api/stats, which counts completed downloads.
function setupDownloadCounts(){
  const meta=document.querySelector('meta[name="store-stats"]');
  if(!meta) return;
  const cards=[...document.querySelectorAll("[data-proof-slug]")];
  if(!cards.length) return;
  cards.forEach(async (slot)=>{
    const slug=slot.dataset.proofSlug;
    if(!slug) return;
    try{
      const response=await fetch(meta.content+"?slug="+encodeURIComponent(slug),{cache:"no-store"});
      if(!response.ok) return;
      const data=await response.json();
      const count=Number(data&&data.downloads);
      if(!Number.isFinite(count)||count<1) return;
      slot.textContent="اتحمّل "+count+" مرة";
      slot.hidden=false;
    }catch{ /* no backend: stay silent, show nothing */ }
  });
}

function setupPurchase(){
  if(!PRODUCT_CONTEXT?.product_slug) return;
  document.querySelectorAll("[data-payment-number]").forEach(el=>el.textContent=STORE_CONTEXT.phone);
  // The order link is built once, where the page is rendered (qa/storefront-build.mjs
  // -> orderUrl). Nothing rewrites it here, so every button carries the same message.
  const copyBtn=document.getElementById("copyBtn");
  if(copyBtn) copyBtn.addEventListener("click",async()=>{
    try{
      await navigator.clipboard.writeText(STORE_CONTEXT.phone);
      const old=copyBtn.textContent;
      copyBtn.textContent="تم النسخ";
      setTimeout(()=>copyBtn.textContent=old,1400);
    }catch{alert("رقم Vodafone Cash: "+STORE_CONTEXT.phone)}
  });
}

if(GUIDE_CONTEXT?.guide_slug) trackEvent("guide_view",{...GUIDE_CONTEXT,source:"guide"});
if(pageType==="store") trackEvent("store_view",{source:"homepage"});
const SEARCH_TERM=CURRENT_URL.searchParams.get("q")||CURRENT_URL.searchParams.get("search")||"";
if(SEARCH_TERM) trackEvent("search",{source:"url_query",query_length:SEARCH_TERM.length});
if(pageType==="product_list") trackEvent("category_view",{source:"products",category:"all_products"});
if(PRODUCT_CONTEXT?.product_slug) trackEvent("product_view",{...PRODUCT_CONTEXT,source:"product_page"});

document.querySelectorAll('a[href^="/products/"]').forEach(a=>{
  if(!ATTRIBUTION_CONTEXT.utm_source&&!ATTRIBUTION_CONTEXT.utm_medium&&!ATTRIBUTION_CONTEXT.utm_campaign) return;
  try{const u=new URL(a.href,location.origin);["utm_source","utm_medium","utm_campaign"].forEach(k=>{if(ATTRIBUTION_CONTEXT[k])u.searchParams.set(k,ATTRIBUTION_CONTEXT[k])});a.href=u.pathname+u.search+u.hash}catch{}
});

document.addEventListener("click",event=>{
  const tracked=event.target.closest("[data-track]");
  if(!tracked) return;
  const metadata={
    label:(tracked.textContent||"").trim().slice(0,100),
    source:tracked.dataset.source||pageType,
    cta_location:tracked.dataset.ctaLocation||"unknown",
    ...productMetadataFrom(tracked)
  };
  const eventName=tracked.dataset.track;
  trackEvent(eventName,metadata);
  // Passive Revenue OS v1 canonical aliases. Keep legacy event names for continuity.
  if(eventName==="buy_intent_click") trackEvent("buy_cta_click",{...metadata,legacy_event:eventName});
  if(eventName==="health_check_click") trackEvent("lead_magnet_click",{...metadata,legacy_event:eventName});
});

setupPurchase();
  setupDownloadCounts();

document.querySelectorAll(".mobile-menu").forEach(menu=>{
  menu.addEventListener("click",event=>{
    if(event.target.closest("a")) menu.removeAttribute("open");
  });
});


const menuToggle=document.getElementById("menuToggle");
const mobileNav=document.getElementById("mobileNav");

function setMobileMenu(open){
  if(!menuToggle||!mobileNav) return;
  menuToggle.setAttribute("aria-expanded",String(open));
  menuToggle.setAttribute("aria-label",open?"إغلاق قائمة التنقل":"فتح قائمة التنقل");
  mobileNav.hidden=!open;
  mobileNav.classList.toggle("is-open",open);
}

if(menuToggle&&mobileNav){
  setMobileMenu(false);

  menuToggle.addEventListener("click",event=>{
    event.preventDefault();
    event.stopPropagation();
    setMobileMenu(menuToggle.getAttribute("aria-expanded")!=="true");
  });

  mobileNav.addEventListener("click",event=>{
    if(event.target.closest("a")) setMobileMenu(false);
  });

  document.addEventListener("click",event=>{
    if(menuToggle.getAttribute("aria-expanded")!=="true") return;
    if(!mobileNav.contains(event.target)&&!menuToggle.contains(event.target)) setMobileMenu(false);
  });

  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&menuToggle.getAttribute("aria-expanded")==="true"){
      setMobileMenu(false);
      menuToggle.focus();
    }
  });

  window.addEventListener("resize",()=>{
    if(window.innerWidth>850) setMobileMenu(false);
  });
}

const lightbox=document.getElementById("lightbox");
const lightboxImage=document.getElementById("lightboxImage");
const lightboxClose=document.getElementById("lightboxClose");
let previousFocus=null;
function closeLightbox(){
  if(!lightbox||!lightboxImage)return;
  lightbox.hidden=true;lightboxImage.removeAttribute("src");lightboxImage.alt="";
  if(previousFocus)previousFocus.focus();
}
document.querySelectorAll("[data-lightbox]").forEach(button=>button.addEventListener("click",()=>{
  if(!lightbox||!lightboxImage||!lightboxClose)return;
  previousFocus=button;const image=button.querySelector("img");
  lightboxImage.src=button.dataset.lightbox;lightboxImage.alt=image?.alt||"معاينة المنتج";
  lightbox.hidden=false;lightboxClose.focus();
}));
if(lightboxClose)lightboxClose.addEventListener("click",closeLightbox);
if(lightbox)lightbox.addEventListener("click",event=>{if(event.target===lightbox)closeLightbox();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&lightbox&&!lightbox.hidden)closeLightbox();});

const observedOnce=new Set();
if("IntersectionObserver" in window){
  const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
    if(!entry.isIntersecting)return;
    const eventName=entry.target.dataset.observe;
    if(eventName&&!observedOnce.has(eventName)){
      observedOnce.add(eventName);
      trackEvent(eventName,{source:pageType,...(PRODUCT_CONTEXT||{})});
      observer.unobserve(entry.target);
    }
  }),{threshold:.25});
  document.querySelectorAll("[data-observe]").forEach(section=>observer.observe(section));
}

// order stays a verified business event; it is never emitted from the public client before payment/order confirmation.


// Product card interactions: favorites, filtering, sharing and lightweight feedback.
const FAVORITES_KEY="de:favorites:v1";
function readFavorites(){
  try{
    const value=JSON.parse(localStorage.getItem(FAVORITES_KEY)||"[]");
    return Array.isArray(value)?new Set(value.filter(Boolean)):new Set();
  }catch{return new Set()}
}
function writeFavorites(favorites){
  try{localStorage.setItem(FAVORITES_KEY,JSON.stringify([...favorites]))}catch{}
}
function ensureToast(){
  let toast=document.querySelector(".de-toast");
  if(toast) return toast;
  toast=document.createElement("div");
  toast.className="de-toast";
  toast.setAttribute("role","status");
  toast.setAttribute("aria-live","polite");
  document.body.appendChild(toast);
  return toast;
}
let toastTimer=null;
function showToast(message){
  const toast=ensureToast();
  toast.textContent=message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove("is-visible"),1800);
}
function setupProductCards(){
  const cards=[...document.querySelectorAll("[data-product-card]")];
  if(!cards.length) return;

  let favorites=readFavorites();
  const countEl=document.querySelector("[data-favorites-count]");
  const filterBtn=document.querySelector("[data-favorites-filter]");
  const emptyEl=document.querySelector("[data-favorites-empty]");

  function applyFilter(){
    const onlyFavorites=filterBtn?.getAttribute("aria-pressed")==="true";
    let visible=0;
    cards.forEach(card=>{
      const show=!onlyFavorites||favorites.has(card.dataset.productSlug||"");
      card.hidden=!show;
      if(show) visible++;
    });
    if(emptyEl) emptyEl.hidden=!(onlyFavorites&&visible===0);
  }

  function refreshFavoriteUI(){
    cards.forEach(card=>{
      const slug=card.dataset.productSlug||"";
      const active=favorites.has(slug);
      const btn=card.querySelector("[data-favorite-toggle]");
      if(btn){
        btn.setAttribute("aria-pressed",String(active));
        const icon=btn.querySelector("span");
        if(icon) icon.textContent=active?"♥":"♡";
        const title=card.dataset.productTitle||"المنتج";
        btn.setAttribute("aria-label",(active?"إزالة ":"إضافة ")+title+(active?" من المفضلة":" إلى المفضلة"));
      }
    });
    if(countEl) countEl.textContent=String(favorites.size);
    applyFilter();
  }

  cards.forEach(card=>{
    const favoriteBtn=card.querySelector("[data-favorite-toggle]");
    favoriteBtn?.addEventListener("click",()=>{
      const slug=card.dataset.productSlug||"";
      const title=card.dataset.productTitle||"المنتج";
      if(!slug) return;
      const adding=!favorites.has(slug);
      if(adding) favorites.add(slug); else favorites.delete(slug);
      writeFavorites(favorites);
      refreshFavoriteUI();
      trackEvent(adding?"favorite_add":"favorite_remove",{product_slug:slug,source:"homepage",cta_location:"product_card"});
      showToast(adding?"تمت إضافة "+title+" للمفضلة":"تمت إزالة "+title+" من المفضلة");
    });

    card.querySelector("[data-share-product]")?.addEventListener("click",async()=>{
      const title=card.dataset.productTitle||"Digital Execution";
      const relative=card.dataset.productUrl||"";
      const url=new URL(relative,window.location.href).href;
      try{
        if(navigator.share){
          await navigator.share({title,text:"شوف "+title+" على Digital Execution",url});
        }else{
          await navigator.clipboard.writeText(url);
          showToast("تم نسخ رابط المنتج");
        }
        trackEvent("product_share",{product_slug:card.dataset.productSlug||"",source:"homepage",cta_location:"product_card"});
      }catch(error){
        if(error?.name!=="AbortError"){
          try{
            await navigator.clipboard.writeText(url);
            showToast("تم نسخ رابط المنتج");
          }catch{}
        }
      }
    });
  });

  filterBtn?.addEventListener("click",()=>{
    const active=filterBtn.getAttribute("aria-pressed")==="true";
    filterBtn.setAttribute("aria-pressed",String(!active));
    applyFilter();
    trackEvent("favorites_filter",{source:"homepage",active:!active,favorites_count:favorites.size});
  });

  refreshFavoriteUI();
}
setupProductCards();


// Professional site footer: shared across pages that load the main script.
function setupProfessionalFooter(){
  const footer=document.querySelector("footer");
  if(!footer) return;

  footer.className="site-footer-pro";
  footer.innerHTML=
    '<div class="container">'+
      '<div class="footer-brand-block">'+
        '<span class="footer-brand-mark" aria-hidden="true">DE</span>'+
        '<span class="footer-trust-pill"><i aria-hidden="true"></i> متجر منتجات رقمية جاهزة</span>'+
        '<strong>Digital Execution</strong>'+
        '<p>منتجات رقمية عملية تساعدك تنجز المهمة أسرع، مع سعر وترخيص وطريقة شراء واستلام واضحة قبل الدفع.</p>'+
      '</div>'+
      '<div class="footer-contact-grid" aria-label="بيانات التواصل والدفع">'+
        '<a class="footer-contact-card" href="mailto:contact@digital-execution.cc" data-track="footer_email_click" data-source="footer" data-cta-location="contact">'+
          '<span class="footer-contact-icon" aria-hidden="true">@</span>'+
          '<span>البريد الرسمي</span>'+
          '<strong>contact@digital-execution.cc</strong>'+
          '<small>للتواصل والاستفسارات</small>'+
        '</a>'+
        '<a class="footer-contact-card" href="https://wa.me/201011673107" target="_blank" rel="noopener noreferrer" data-track="footer_whatsapp_click" data-source="footer" data-cta-location="contact">'+
          '<span class="footer-contact-icon" aria-hidden="true">WA</span>'+
          '<span>واتساب</span>'+
          '<strong>01011673107</strong>'+
          '<small>للتواصل وإرسال إثبات الدفع</small>'+
        '</a>'+
        '<div class="footer-contact-card">'+
          '<span class="footer-contact-icon" aria-hidden="true">VC</span>'+
          '<span>فودافون كاش</span>'+
          '<strong>01011673107</strong>'+
          '<button class="footer-copy-btn" type="button" data-copy-footer-cash>نسخ رقم الدفع</button>'+
        '</div>'+
      '</div>'+
      '<div class="footer-service-row" aria-label="معلومات الخدمة">'+
        '<span><b>الدفع:</b> فودافون كاش</span>'+
        '<span><b>التواصل:</b> واتساب والبريد الرسمي</span>'+
        '<span><b>الاستلام:</b> رقمي بعد التحقق من الدفع</span>'+
      '</div>'+
      '<nav class="footer-nav-pro" aria-label="روابط مهمة">'+
        '<a href="/products/">المنتجات</a>'+
        '<a href="/licenses.html">التراخيص</a>'+
        '<a href="/updates/">التحديثات</a>'+
        '<a href="/terms.html">الشروط</a>'+
        '<a href="/privacy.html">الخصوصية</a>'+
      '</nav>'+
      '<div class="footer-divider" aria-hidden="true"></div>'+
      '<div class="footer-bottom">'+
        '<p>رقم واتساب هو نفسه رقم فودافون كاش المعتمد للدفع.</p>'+
        '<p>© 2026 Digital Execution — جميع الحقوق محفوظة.</p>'+
      '</div>'+
    '</div>';

  const cashCopy=footer.querySelector("[data-copy-footer-cash]");
  cashCopy?.addEventListener("click",async()=>{
    try{
      await navigator.clipboard.writeText(STORE_CONTEXT.phone);
      const old=cashCopy.textContent;
      cashCopy.textContent="تم نسخ الرقم";
      trackEvent("footer_cash_copy",{source:"footer",cta_location:"payment"});
      setTimeout(()=>cashCopy.textContent=old,1400);
    }catch{
      alert("رقم فودافون كاش: "+STORE_CONTEXT.phone);
    }
  });
}
setupProfessionalFooter();


const PRODUCT_REGISTRY_URL="/data/products.json";
let productRegistryPromise;
function loadProductRegistry(){
  if(!productRegistryPromise){
    productRegistryPromise=fetch(PRODUCT_REGISTRY_URL,{credentials:"same-origin"})
      .then(response=>{if(!response.ok)throw new Error("registry "+response.status);return response.json()})
      .then(rows=>Array.isArray(rows)?rows:[]);
  }
  return productRegistryPromise;
}
function normalizeCatalogText(value){
  return String(value||"").toLocaleLowerCase("ar-EG")
    .normalize("NFKD").replace(/[\u064B-\u065F\u0670]/g,"")
    .replace(/[أإآ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه")
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
}
// Light Arabic stemming for catalog search: a buyer types "عيادة" or "محامي"
// while the registry says "العيادات" and "المحامي". Dropping the article and one
// plural/possessive ending and the weak letters that broken plurals change
// (متجر/متاجر, مكتب/مكاتب) makes both sides meet without changing stored data.
function stemCatalogText(value){
  return normalizeCatalogText(value).split(" ").filter(Boolean)
    .map(word=>{
      const base=word.replace(/^(وال|بال|كال|فال|ال)/,"").replace(/(ات|ون|ين|ها|هم|ه|ي)$/,"");
      const skeleton=base.replace(/[اوي]/g,"");
      return skeleton.length>=3?skeleton:base;
    })
    .filter(Boolean).join(" ");
}
function setupCatalogSearch(){
  if(pageType!=="product_list") return;
  const input=document.getElementById("catalogSearch");
  const status=document.querySelector("[data-catalog-count]");
  const empty=document.querySelector("[data-catalog-empty]");
  const cards=[...document.querySelectorAll("[data-product-card]")];
  if(!input||!cards.length) return;
  const wrap=document.querySelector("[data-catalog-search]");
  const chips=[...document.querySelectorAll("[data-catalog-filter]")];
  const sections=[...document.querySelectorAll("[data-catalog-section]")];
  const clearBtn=document.querySelector("[data-catalog-clear]");
  const resetBtn=document.querySelector("[data-catalog-reset]");
  let family="all";
  const indexed=cards.map(card=>({
    card,
    family:card.dataset.family||"other",
    text:stemCatalogText((card.dataset.search||"")+" "+(card.textContent||""))
  }));
  const apply=()=>{
    const q=stemCatalogText(input.value);
    let shown=0;
    for(const item of indexed){
      const match=(family==="all"||item.family===family)&&(!q||item.text.includes(q));
      item.card.hidden=!match;
      if(match) shown++;
    }
    for(const section of sections){
      const key=section.dataset.catalogSection;
      section.hidden=!indexed.some(item=>!item.card.hidden&&item.family===key);
    }
    for(const chip of chips) chip.setAttribute("aria-pressed",String((chip.dataset.catalogFilter||"all")===family));
    if(wrap) wrap.dataset.filled=String(Boolean(input.value.trim()));
    if(status) status.textContent=q?shown+" نتيجة من "+cards.length:cards.length+" منتج منشور";
    if(empty) empty.hidden=shown!==0;
  };
  const share=()=>{
    if(!window.history?.replaceState) return;
    const url=new URL(location.href);
    const q=input.value.trim();
    if(q) url.searchParams.set("q",q); else url.searchParams.delete("q");
    history.replaceState(null,"",url.pathname+(url.search||"")+(url.hash||""));
  };
  input.addEventListener("input",apply);
  input.addEventListener("change",()=>{
    const q=normalizeCatalogText(input.value);
    share();
    if(q) trackEvent("search",{source:"catalog",query_length:q.length,results:cards.filter(card=>!card.hidden).length});
  });
  clearBtn?.addEventListener("click",()=>{input.value="";apply();share();input.focus()});
  resetBtn?.addEventListener("click",()=>{input.value="";family="all";apply();share();input.focus()});
  for(const chip of chips) chip.addEventListener("click",()=>{
    family=chip.dataset.catalogFilter||"all";
    trackEvent("catalog_filter",{source:"catalog",filter:family});
    apply();
  });
  const initial=new URL(location.href).searchParams.get("q");
  if(initial){input.value=initial}
  apply();
}
function appendTextList(parent,items){
  const list=document.createElement("ul");
  for(const item of items||[]){const li=document.createElement("li");li.textContent=item;list.append(li)}
  parent.append(list);
}
function renderPurchaseFacts(product){
  const buy=document.getElementById("buy");
  if(!buy||document.querySelector(".purchase-facts-section")) return;
  const section=document.createElement("section");
  section.className="section purchase-facts-section";
  section.setAttribute("aria-labelledby","purchase-facts-title");
  const shell=document.createElement("div");shell.className="container purchase-facts-shell";
  const intro=document.createElement("div");
  const eyebrow=document.createElement("span");eyebrow.className="eyebrow";eyebrow.textContent="قبل الشراء";
  const title=document.createElement("h3");title.id="purchase-facts-title";title.textContent="اعرف بالضبط إيه اللي هتستلمه وحدود المنتج.";
  const copy=document.createElement("p");copy.textContent="المعلومات دي جاية من سجل المنتج المعتمد، عشان قرار الشراء يبقى مبني على محتويات وسياسة دعم وحدود واضحة.";
  intro.append(eyebrow,title,copy);
  const grid=document.createElement("div");grid.className="purchase-facts-grid";
  const facts=[
    ["المحتويات",product.offer?.contents||[],"list"],
    ["الدعم",product.trust?.support_policy||"راجع صفحة المنتج وسياسة الدعم.","text"],
    ["الحدود",product.offer?.limitations||[],"list"],
    ["التسليم والتحديثات",[product.delivery?.method==="manual_after_payment_verification"?"التسليم بعد التحقق اليدوي من الدفع: رابط التحميل بيتبعت على واتساب.":"راجع طريقة التسليم الموضحة في صفحة المنتج.",product.delivery?.update_policy].filter(Boolean),"list"]
  ];
  for(const [label,value,type] of facts){
    const card=document.createElement("div");card.className="purchase-fact";
    const heading=document.createElement("strong");heading.textContent=label;card.append(heading);
    if(type==="list") appendTextList(card,value);
    else {const p=document.createElement("p");p.textContent=value;card.append(p)}
    grid.append(card);
  }
  shell.append(intro,grid);section.append(shell);buy.before(section);
}
function setupRegistryBackedUI(){
  if(!["store","product"].includes(pageType)) return;
  loadProductRegistry().then(rows=>{
    const published=rows.filter(p=>p?.status==="published");
    const bySlug=new Map(published.map(p=>[p.slug,p]));
    document.querySelectorAll("[data-intent-product]").forEach(link=>{
      const product=bySlug.get(link.dataset.intentProduct);
      if(!product){link.hidden=true;return}
      link.href="/"+product.product_url;
      const name=link.querySelector("strong");if(name)name.textContent=product.name;
    });
    if(PRODUCT_CONTEXT?.product_slug){
      const product=bySlug.get(PRODUCT_CONTEXT.product_slug);
      if(product) renderPurchaseFacts(product);
    }
  }).catch(()=>{});
}
// Store pages ship the site header as markup (no header.js), so the same menu
// behaviour is wired here: one header for the whole site, one toggle.
function setupSiteHeader(){
  const shell=document.querySelector(".site-header-shell");
  if(!shell) return;
  const button=shell.querySelector(".site-header-menu-btn");
  const menu=shell.querySelector("#siteHeaderMobile");
  if(!button||!menu) return;
  const setOpen=open=>{
    button.setAttribute("aria-expanded",String(open));
    button.setAttribute("aria-label",open?"إغلاق القائمة":"فتح القائمة");
    button.textContent=open?"×":"☰";
    menu.hidden=!open;
  };
  button.addEventListener("click",()=>setOpen(menu.hidden));
  menu.addEventListener("click",event=>{if(event.target.closest("a"))setOpen(false)});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!menu.hidden){setOpen(false);button.focus()}});
  window.addEventListener("resize",()=>{if(innerWidth>900)setOpen(false)});
}
setupSiteHeader();
setupCatalogSearch();
setupRegistryBackedUI();
