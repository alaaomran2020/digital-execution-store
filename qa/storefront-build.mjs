// Renders the store's product surfaces from data/products.json.
//
// One flag decides what a visitor sees: data/storefront-mode.json -> productsVisible.
//   false -> the reversible pause notices that are on the site today (no change).
//   true  -> the product-first storefront: catalog with search and filters, product
//            pages, the homepage product rail and the homepage free-tools strip,
//            all built from the registry.
//
// Nothing here flips the flag. The owner opens the store by changing it; this
// script then renders exactly what that decision means. Run without --write to
// check for drift (CI does this in both modes).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {visible as syncVisible} from './sync-storefront.mjs';
import {addOwnershipMeta} from './adsense-ownership-meta.mjs';
import {catalogCard,media,familyOf,groupByFamily,imageIsBlank,fieldOf,siteHeader,orderUrl,arabicCount,RELATED_GUIDES,guideTitle,imageMeta} from './storefront-parts.mjs';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const dateText = (value) => {
  const [year, month, day] = String(value).split('-');
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
};
const money = (value) => Number(value).toLocaleString('en-US');

const SITE = 'https://digital-execution.cc';
const PHONE = '01011673107';
const WHATSAPP = '201011673107';
// The order link itself lives in storefront-parts.mjs so the catalogue cards and
// the product pages cannot build two different messages.
export {orderUrl} from './storefront-parts.mjs';
const HEAD_START = '<!-- storefront:first-screen:start -->';
const HEAD_END = '<!-- storefront:first-screen:end -->';
const FREE_START = '<!-- storefront:free-tools:start -->';
const FREE_END = '<!-- storefront:free-tools:end -->';
const CSS_MARKER = '<!-- storefront:first-screen:css -->';
// Bumped whenever the storefront CSS or JS changes, so a phone that cached the
// old file picks up the new one instead of rendering yesterday's layout.
const ASSET_V = '20261230a';
// The download counter is only rendered as a live hook when a backend exists.
// With no backend the cards show their trust signals and no number at all.
// The Arabic body and display faces are the two that move every headline on a
// product page when they swap in (CLS 0.23 measured on the live product page).
// Preloading them means the swap happens before the first paint instead of after.
const FONT_PRELOAD = '<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2"><link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/fonts/ibm-plex-sans-arabic-arabic-700-normal.woff2">';
const CSS_LINKS = `<link rel="stylesheet" href="/design-system/tokens.css?v=${ASSET_V}"><link rel="stylesheet" href="/design-system/components.css?v=${ASSET_V}"><link rel="stylesheet" href="/design-system/product-first.css?v=${ASSET_V}"><link rel="stylesheet" href="/design-system/identity.css?v=${ASSET_V}"><link rel="stylesheet" href="/design-system/typography.css?v=${ASSET_V}">`;

const products = JSON.parse(read('data/products.json'));
const walkthroughs = JSON.parse(read('qa/product-walkthroughs.json'));
const mode = JSON.parse(read('data/storefront-mode.json'));
const visible = mode.productsVisible === true;
const published = products.filter((product) => product.status === 'published');
// The download counter is only rendered as a live hook when a backend exists.
// With no backend the cards show their trust signals and no number at all.
const STATS_META = mode.commerceBackend === true ? '<meta name="store-stats" content="/api/stats">' : '';
const release = (product) => `<span data-registry-release>الإصدار ${product.version} · آخر تحديث <time datetime="${product.last_updated}">${dateText(product.last_updated)}</time></span>`;

const pauseNotice = () => read('qa/templates/pause-notice.tpl');
// A single product that is not on sale while the store is open: never the
// store-wide pause notice, which would tell a buyer the whole catalogue closed.
const productUnavailable = (product) => read('qa/templates/product-unavailable.tpl').replaceAll('{{NAME}}', esc(product.name));

/* ---------- product page ---------- */
// The one place that decides how a product page lets a buyer in.
// Paid -> a cart entry, which the page reveals only where a checkout can run: the
// entry ships hidden and /assets/commerce/entry.js unhides it after asking the host
// whether /api/orders answers. On the static host that serves the live domain there
// is no function, so the entry stays hidden and the buyer sees exactly what the site
// shows today (the WhatsApp action). Free -> its own route, never the cart.
export function buyActions(product, {commerce = mode.commerceBackend === true} = {}) {
  const isFree = !Number(product.price) || Number(product.price) <= 0;
  return {
    isFree,
    cartHref: !isFree ? `/cart/?add=${encodeURIComponent(product.slug)}` : null,
    // true when the build itself knows there is no backend: the entry ships hidden
    // and is revealed by the host check at runtime.
    cartNeedsBackend: !commerce,
    freeHref: isFree ? (product.access_url || product.download_url || '/tools/') : null,
  };
}

function productWalkthrough(product, story) {
  if (!story) return '';
  const shot = `assets/previews/walkthroughs/${product.slug}.webp`;
  const meta = imageMeta(shot);
  if (!meta?.width || !meta?.height) throw new Error(`Missing walkthrough screenshot: ${product.slug}`);
  const src = `/${esc(shot)}`;
  return `<section class="ds-section pf-walkthrough" id="worked-example" data-worked-example aria-labelledby="worked-example-title"><div class="ds-container pf-walkthrough-grid">
<div class="pf-walkthrough-copy">
<h2 id="worked-example-title">مثال عملي</h2>
<p class="pf-walkthrough-note">الأرقام للتوضيح فقط، مش بيانات عميل.</p>
<p>${esc(story.example)}</p>
<h3>لمين يناسب ومين مش محتاجه؟</h3>
<p>${esc(story.audience)}</p>
<h3>إمتى تختار الباكدج ده؟</h3>
<p>${esc(story.choose)}</p>
</div>
<figure class="pf-walkthrough-shot"><a href="${src}" aria-label="افتح لقطة المنتج بالحجم الكامل"><img src="${src}" width="${meta.width}" height="${meta.height}" alt="${esc(story.image)}" loading="lazy" decoding="async"></a><figcaption>${esc(story.image)}. لقطة من إصدار ${esc(product.version)} ببيانات تجريبية. دوس على الصورة عشان تفتحها بالحجم الكامل.</figcaption></figure>
</div></section>`;
}

function productPage(product, {commerce = mode.commerceBackend === true} = {}) {
  const story = walkthroughs[product.slug];
  const name = esc(product.name);
  // The hero opens with the outcome the buyer gets, not the module list; the module
  // list still names what is inside, one section down. The same sentence is the meta
  // and social description, because it reads as a sentence there too.
  const line = esc(product.offer?.outcome || product.short_description || '');
  const url = `${SITE}/${product.product_url}`;
  const price = product.price;
  const list = product.commerce?.list_price;
  const savings = product.commerce?.savings;
  const demo = product.demo_url
    ? `<a class="ds-btn" href="${esc(product.demo_url)}" target="_blank" rel="noopener noreferrer" data-track="demo_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="hero">جرّب النسخة التجريبية</a>`
    : '';
  const selfService = product.demo_url ? `<p class="ds-small pf-self-service">تبدأ بنفسك في 3 خطوات: (1) جرّب النسخة التجريبية ببيانات تجريبية جاهزة. (2) بعد الاستلام افتح الملف وجرّب بيانات الـDemo. (3) امسح البيانات التجريبية واكتب أصنافك. ده منتج Self-Service: مش محتاج شرح أو دعم فردي عشان تبدأ، ومعاه دليل استخدام عربي.</p>` : '';
  // The differentiation points are proof, not first-screen copy: they belong in the
  // "why" column where the buyer is already deciding, and there every point the
  // registry holds is printed (the pills used to stop at four, which is how
  // "بدون API أو سيرفر أو اشتراك" disappeared from the page).
  const proof = (product.market?.differentiation || []).map((item) => `<li>${esc(item)}</li>`).join('');
  const proofList = proof ? `<ul class="pf-why-list pf-why-proof">${proof}</ul>` : '';
  // The three things a buyer reads before deciding, in plain words: the problem,
  // what is inside, and what they will be doing in the first ten minutes.
  const problem = story?.problem || product.market?.problem || '';
  const insideList = (product.offer?.contents || []).map((item) => `<li>${esc(item)}</li>`).join('');
  const firstSteps = (story?.steps || product.offer?.first_10_minutes || []).map((item) => `<li>${esc(item)}</li>`).join('');
  // Who the product is for comes from the registry audience, printed in the same
  // column as the problem it solves: a buyer decides "this is me" before reading
  // the contents.
  const audience = (product.market?.audience || []).filter(Boolean);
  const who = audience.length ? `<p class="pf-who"><strong>لمين:</strong> ${audience.map((item) => esc(item)).join(' · ')}</p>` : '';
  const whyBlock = (problem || insideList || firstSteps) ? `<section class="ds-section pf-why" id="why"><div class="ds-container pf-why-grid">
${problem ? `<div class="pf-why-col"><h2>المشكلة اللي بيحلها</h2><p>${esc(problem)}</p>${who}${proofList}</div>` : ''}
${insideList ? `<div class="pf-why-col"><h2>إيه اللي جواه</h2><ul class="pf-why-list">${insideList}</ul></div>` : ''}
${firstSteps ? `<div class="pf-why-col"><h2>${story ? 'إزاي بتستخدمه؟' : 'أول 10 دقايق'}</h2><ol class="pf-why-steps">${firstSteps}</ol></div>` : ''}
</div></section>` : '';
  const contents = (product.offer?.contents || []).map((item) => `<li>${esc(item)}</li>`).join('');
  const limits = (product.offer?.limitations || []).map((item) => `<li>${esc(item)}</li>`).join('');
  const previews = (product.trust?.previews || []).filter(Boolean);
  // Real screenshots of the product itself, as a swipe strip the buyer can step
  // through on a phone. Each image is a crop of the actual file (workbook sheet or
  // app screen), so what the buyer sees is what they get. Tapping opens it full size.
  // Phase 2 entry points, decided in buyActions() so the rule is testable on its
  // own: a paid product goes to the cart, and only once the commerce backend is
  // deployed (data/storefront-mode.json -> commerceBackend); a free product never
  // goes through the cart, it has its own route.
  const {isFree, cartHref, cartNeedsBackend, freeHref} = buyActions(product, {commerce});
  const cartAction = cartHref
    ? `<a class="ds-btn ds-btn--ghost pf-cart" href="${cartHref}"${cartNeedsBackend ? ' data-commerce-entry hidden' : ''} data-track="add_to_cart" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="hero">أضف للسلة</a>`
    : '';
  const freeAction = isFree
    ? `<a class="ds-btn ds-btn--primary pf-free" href="${esc(freeHref)}" data-track="free_download" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="hero">حمّله مجانًا</a>`
    : '';
  const gallery = previews.length > 1
    ? `<div class="pf-shots" data-shots="${previews.length}"><div class="pf-shots-track" id="pfShots" tabindex="0" aria-label="صور من المنتج">${previews.map((shot, index) => {
      // The screenshot's own pixel size: the slides have four different aspect
      // ratios, so without it the strip jumps as each one decodes.
      const meta = imageMeta(shot);
      const dims = meta && meta.width && meta.height ? ` width="${meta.width}" height="${meta.height}"` : '';
      // The strip sits under the price and the order button, so none of it is
      // needed to paint the first screen: every shot waits until it is scrolled to.
      return `<button type="button" class="pf-shot" data-lightbox="../../${esc(shot)}?v=${ASSET_V}" aria-label="تكبير صورة ${index + 1} من ${previews.length}"><img src="../../${esc(shot)}?v=${ASSET_V}" alt="${name} - صورة ${index + 1}" loading="lazy" fetchpriority="low" decoding="async"${dims}></button>`;
    }).join('')}</div><p class="pf-shots-hint">${previews.length} صور من المنتج نفسه — اسحب لرؤية الباقي، ودوس على أي صورة تكبر.</p></div>`
    : '';
  const lightbox = previews.length > 1
    ? `<div class="pf-lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-label="تكبير صورة المنتج"><button class="pf-lightbox-close" id="lightboxClose" type="button" aria-label="إغلاق الصورة">×</button><img id="lightboxImage" alt="" loading="lazy" src="../../${esc(previews[0])}"></div>`
    : '';
  const billing = product.commerce?.billing === 'one_time' ? `لأ. ${price} جنيه مرة واحدة.` : `طريقة الدفع: ${product.commerce?.billing || 'حسب صفحة الدفع'}.`;
  const license = product.trust?.license || {};
  const faq = [
    ['إزاي أستلم المنتج؟', 'حوّل مبلغ المنتج على فودافون كاش 01011673107، وبعد التحويل ابعت لنا على واتساب صورة أو رقم عملية التحويل ورقم الموبايل اللي حوّلت منه واسم المنتج. هنأكد استلام المبلغ من سجل المحفظة، وبعدها يوصلك المنتج مباشرة على نفس المحادثة. مهم: التسليم بيتم بعد تأكيد وصول المبلغ فعليًا في المحفظة، مش بصورة التحويل لوحدها.'],
    ['فيه اشتراك شهري؟', billing],
    ['التحديثات؟', product.delivery?.update_policy || ''],
    ['الترخيص؟', license.type ? (license.resell_allowed ? `ترخيص ${license.type}، ويسمح بإعادة البيع.` : `ترخيص ${license.type}، وإعادة البيع أو التوزيع غير مسموح.`) : ''],
    ['الدعم؟', product.trust?.support_policy || ''],
  ].filter(([, answer]) => answer);
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: product.name,
    description: product.short_description || product.offer?.outcome || '',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Modern desktop web browser',
    offers: {'@type': 'Offer', price: String(price), priceCurrency: product.currency, availability: 'https://schema.org/InStock', url},
    brand: {'@type': 'Brand', name: 'Digital Execution'},
    publisher: {'@type': 'Organization', name: 'Digital Execution'},
    softwareVersion: product.version,
    url,
    image: `${SITE}/${product.image}`,
    inLanguage: 'ar-EG',
    sku: product.slug,
    dateModified: product.last_updated,
  };
  const header = siteHeader({
    links: [['/', 'الرئيسية'], ['/products/', 'المنتجات'], ['/tools/', 'الأدوات المجانية'], ['#buy', 'السعر والدفع'], ['#more', 'التفاصيل']],
    cta: [orderUrl(product, price), `اطلب على واتساب — ${price} جنيه`, ' target="_blank" rel="noopener noreferrer" data-track="product_whatsapp_click" data-product-slug="' + esc(product.slug) + '" data-source="product_page" data-cta-location="header"'],
  });
  const hero = media(product, '../../', 'hero');
  const heroBlank = imageIsBlank(product.image);
  const related = published
    .filter((item) => item.slug !== product.slug)
    .sort((a, b) => Number(familyOf(b).key === familyOf(product).key) - Number(familyOf(a).key === familyOf(product).key))
    .slice(0, 4);
  const guides = (RELATED_GUIDES[product.slug] || []).map((slug) => ({slug, title: guideTitle(slug)})).filter((guide) => guide.title);
  const guidesBlock = guides.length
    ? `<section class="ds-section pf-guides" id="guides"><div class="ds-container"><div class="ds-section-head"><h2 id="guides-title">اقرا قبل ما تشتري</h2><a class="ds-section-link" href="/guides/">كل الأدلة ←</a></div><ul class="pf-guides-list">${guides.map((guide) => `<li><a href="/guides/${guide.slug}/">${esc(guide.title)}</a></li>`).join('')}</ul></div></section>`
    : '';
  const relatedBlock = related.length
    ? `<section class="pf-related" aria-labelledby="related-title"><div class="ds-container"><div class="ds-section-head"><h2 id="related-title">منتجات تانية</h2><a class="ds-section-link" href="/products/">كل المنتجات ←</a></div><div class="pf-grid">${related.map((item) => catalogCard(item, '/')).join('')}</div></div></section>`
    : '';

  return syncVisible(`<!doctype html>
<html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f8faff">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
${STATS_META}
<meta name="author" content="Digital Execution">
<link rel="icon" type="image/svg+xml" href="../../favicon/favicon.svg">
${FONT_PRELOAD}
<title>${name} | Digital Execution</title>
<meta name="description" content="${line}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="ar-EG" href="${url}">
<meta property="og:type" content="product"><meta property="og:locale" content="ar_EG">
<meta property="og:title" content="${name}"><meta property="og:description" content="${line}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/${esc(product.image)}">
<meta property="og:site_name" content="Digital Execution">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="../../design-system/tokens.css?v=${ASSET_V}">
<link rel="stylesheet" href="../../design-system/components.css?v=${ASSET_V}">
<link rel="stylesheet" href="../../design-system/product-first.css?v=${ASSET_V}"><link rel="stylesheet" href="../../design-system/identity.css?v=${ASSET_V}"><link rel="stylesheet" href="/design-system/typography.css?v=${ASSET_V}">
<link rel="stylesheet" href="/header.css?v=20261020-premium">
<link rel="stylesheet" href="/footer.css?v=20261020-premium">
${story ? '<link rel="stylesheet" href="/design-system/product-walkthrough.css">' : ''}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script type="application/ld+json">${JSON.stringify({'@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
  {'@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${SITE}/`},
  {'@type': 'ListItem', position: 2, name: 'المنتجات', item: `${SITE}/products/`},
  {'@type': 'ListItem', position: 3, name: name, item: url},
]})}</script>
</head><body class="ds-page" data-page="product" data-product-slug="${esc(product.slug)}" data-product-name="${name}" data-product-version="${esc(product.version)}" data-product-price="${price}" data-product-currency="${esc(product.currency)}" data-list-price="${esc(list ?? '')}" data-savings="${esc(savings ?? '')}" data-product-status="${esc(product.status)}" data-published-version="${esc(product.lifecycle?.published_version)}" data-last-updated="${esc(product.last_updated)}">
${header}
<main id="main">
<div class="ds-container pf-crumb-wrap"><ul class="ds-breadcrumb"><li><a href="/">الرئيسية</a></li><li><a href="/products/">المنتجات</a></li><li aria-current="page">${name}</li></ul></div>
<section class="pf-hero"><div class="ds-container">
<div class="pf-hero-grid${heroBlank ? ' pf-hero-grid--text' : ''}">
${heroBlank ? '' : `<figure class="pf-media">${hero}</figure>`}
<div class="pf-hero-copy">
<h1>${name}</h1>
<p class="pf-hero-lead">${line}</p>
${gallery}
<div class="pf-hero-price"><strong>${price} جنيه</strong>${list && savings && Number(list) > Number(price) ? `<s>${money(list)} جنيه</s><span class="pf-save">وفّر ${savings} جنيه</span>` : ''}</div>
<div class="ds-actions pf-hero-actions">${cartAction}${freeAction}<a class="ds-btn ds-btn--primary" id="orderWhatsApp" href="${orderUrl(product, price)}" target="_blank" rel="noopener noreferrer" data-track="product_whatsapp_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="hero">اطلب على واتساب — ${price} جنيه</a>${demo}</div>
<div class="pf-how"><ol class="pf-steps"><li>دوس «اطلب على واتساب» وابعتلنا اسم المنتج.</li><li>حوّل المبلغ على فودافون كاش.</li><li>ابعت صورة التحويل في نفس المحادثة، وبعد التحقق اليدوي من الدفع هنبعتلك رابط التحميل على واتساب.</li></ol></div>

</div>
</div></div></section>
${whyBlock}
${productWalkthrough(product, story)}
<section class="ds-section pf-buy" id="buy"><div class="ds-container pf-buy-grid">
<div>
<h2>الدفع بفودافون كاش</h2>
<div class="pf-pay"><small>Vodafone Cash</small><strong data-payment-number>${PHONE}</strong><button id="copyBtn" class="ds-btn" type="button" data-track="copy_payment_number" data-source="product_page" data-cta-location="checkout">انسخ الرقم</button></div>
<ol class="pf-steps"><li>حوّل مبلغ ${price} جنيهًا إلى رقم فودافون كاش: ${PHONE}</li><li>بعد التحويل، ابعت لنا على واتساب: صورة أو رقم عملية التحويل + رقم الموبايل اللي حوّلت منه + اسم المنتج.</li><li>هنأكد استلام المبلغ من سجل المحفظة، وبعدها يوصلك المنتج مباشرة على نفس المحادثة.</li></ol><p>مهم: التسليم بيتم بعد تأكيد وصول المبلغ فعليًا في المحفظة، مش بصورة التحويل لوحدها.</p>
<p class="pf-release">${release(product)}</p>
${selfService ? selfService + '\n' : ''}</div>
<div class="pf-buy-cta">
<a id="waBtn" class="ds-btn ds-btn--primary pf-wa" href="${orderUrl(product, price)}" target="_blank" rel="noopener noreferrer" data-track="product_whatsapp_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="checkout">اطلب على واتساب — ${price} جنيه</a>
<p class="ds-small">مش بنطلب منك PIN ولا كود. خزّن نسخة من الملف عندك بعد ما تستلمه.</p>
</div>
</div></section>
<section class="ds-section pf-more purchase-facts-section" id="more"><div class="ds-container">
<h2 class="pf-more-title">تفاصيل أكتر</h2>

${limits || product.trust?.support_policy ? `<details class="pf-details" open><summary>الحدود والترخيص</summary>${limits ? `<ul>${limits}</ul>` : ''}${product.trust?.support_policy ? `<p>${esc(product.trust.support_policy)}</p>` : ''}</details>` : ''}
${product.offer?.mechanism ? `<details class="pf-details"><summary>بيشتغل إزاي</summary><p>${esc(product.offer.mechanism)}</p></details>` : ''}
${faq.length ? `<details class="pf-details"><summary>أسئلة بتتكرر</summary><dl>${faq.map(([question, answer]) => `<dt>${esc(question)}</dt><dd>${esc(answer)}</dd>`).join('')}</dl></details>` : ''}
</div></section>
${guidesBlock}
${relatedBlock}
</main>
<div class="pf-mobilebar"><div><small>${name}</small><strong>${price} جنيه</strong></div><a href="${orderUrl(product, price)}" target="_blank" rel="noopener noreferrer" data-track="product_whatsapp_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="mobile_sticky">اطلب على واتساب</a></div>
${lightbox}
<footer></footer>
<script src="../../script.js?v=20261212-pf" defer></script>
${commerce ? '' : '<script type="module" src="/assets/commerce/entry.js?v=20261215"></script>'}
<script src="/footer.js?v=20261020-premium" defer></script>
</body></html>
`, product, product.slug !== 'business-bundle');
}

/* ---------- catalog page ---------- */
function catalogPage(list) {
  const url = `${SITE}/products/`;
  const groups = groupByFamily(list);
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'منتجات Digital Execution',
    numberOfItems: list.length,
    itemListElement: list.map((product, index) => ({'@type': 'ListItem', position: index + 1, url: `${SITE}/${product.product_url}`, name: product.name})),
  };
  const chips = [
    `<button class="pf-filter" type="button" data-catalog-filter="all" aria-pressed="true">الكل <b>${list.length}</b></button>`,
    ...groups.map(({family, items}) => `<button class="pf-filter" type="button" data-catalog-filter="${family.key}" aria-pressed="false">${esc(family.label)} <b>${items.length}</b></button>`),
  ].join('');
  const sections = groups.map(({family, items}) => `<section class="pf-section" data-catalog-section="${family.key}" aria-labelledby="section-${family.key}">
<div class="pf-section-head"><h2 id="section-${family.key}">${esc(family.label)}</h2><span>${arabicCount(items.length, {one: 'منتج واحد', two: 'منتجين', few: 'منتجات', many: 'منتجًا'})} · ${[...new Set(items.map((item) => fieldOf(item).label))].join(' · ')}</span></div>
<div class="pf-grid">
${items.map((product) => catalogCard(product, '../')).join('\n')}
</div></section>`).join('\n');
  const header = siteHeader({
    links: [['/', 'الرئيسية'], ['/products/', 'المنتجات'], ['/tools/', 'الأدوات المجانية'], ['/services/', 'الخدمات']],
    cta: ['/tools/', 'الأدوات المجانية'],
  });
  return `<!doctype html>
<html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f8faff">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="author" content="Digital Execution">
<link rel="icon" type="image/svg+xml" href="../favicon/favicon.svg">
${FONT_PRELOAD}
<title>المنتجات | Digital Execution</title>
${STATS_META}
<meta name="description" content="كل منتجات Digital Execution في صفحة واحدة: أنظمة إدارة وباكجات مهنية بسعر واضح، والدفع مرة واحدة.">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="ar-EG" href="${url}">
<meta property="og:type" content="website"><meta property="og:locale" content="ar_EG">
<meta property="og:title" content="المنتجات | Digital Execution"><meta property="og:description" content="كل منتجات Digital Execution في صفحة واحدة: أنظمة إدارة وباكجات مهنية بسعر واضح، والدفع مرة واحدة.">
<meta property="og:url" content="${url}"><meta property="og:site_name" content="Digital Execution">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="../design-system/tokens.css?v=${ASSET_V}">
<link rel="stylesheet" href="../design-system/components.css?v=${ASSET_V}">
<link rel="stylesheet" href="../design-system/product-first.css?v=${ASSET_V}"><link rel="stylesheet" href="../design-system/identity.css?v=${ASSET_V}"><link rel="stylesheet" href="/design-system/typography.css?v=${ASSET_V}">
<link rel="stylesheet" href="/header.css?v=20261020-premium">
<link rel="stylesheet" href="/footer.css?v=20261020-premium">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head><body class="ds-page" data-page="product_list">
${header}
<main id="main">
<section class="pf-catalog"><div class="ds-container">
<div class="pf-head"><div><h1>المنتجات</h1><p>كل منتج جاهز تشتغل بيه على طول. سعر واحد، دفعة واحدة، والتسليم بعد التحقق اليدوي من الدفع: رابط التحميل بيتبعت على واتساب.</p></div></div>
<div class="pf-toolbar" data-catalog-search>
<div class="pf-search">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.6-3.6"></path></svg>
<label class="pf-search-label" for="catalogSearch">ابحث في المنتجات</label>
<input id="catalogSearch" type="search" inputmode="search" autocomplete="off" placeholder="دوّر على منتج أو شغلانة…">
<button class="pf-clear" type="button" data-catalog-clear aria-label="مسح البحث">×</button>
</div>
<div class="pf-filters" role="group" aria-label="فلترة المنتجات حسب النوع">${chips}</div>
</div>
<p class="pf-count" id="catalogSearchStatus" aria-live="polite"><span data-catalog-count>${list.length} منتج</span></p>
<div class="pf-sections">
${sections}
</div>
<div class="pf-how"><p><strong>الدفع بفودافون كاش</strong></p><ol class="pf-steps"><li>حوّل مبلغ المنتج إلى رقم فودافون كاش: 01011673107</li><li>بعد التحويل، ابعت لنا على واتساب: صورة أو رقم عملية التحويل + رقم الموبايل اللي حوّلت منه + اسم المنتج.</li><li>هنأكد استلام المبلغ من سجل المحفظة، وبعدها يوصلك المنتج مباشرة على نفس المحادثة.</li></ol><p>مهم: التسليم بيتم بعد تأكيد وصول المبلغ فعليًا في المحفظة، مش بصورة التحويل لوحدها.</p></div>
<div class="ds-empty" data-catalog-empty hidden>
<strong>مفيش حاجة بالاسم ده</strong>
<p>جرّب كلمة أقصر، أو اضغط «الكل» تشوف كل المنتجات.</p>
<button class="ds-btn" type="button" data-catalog-reset>وريني كل المنتجات</button>
</div>
</div></section>
</main>
<footer></footer>
<script src="../script.js?v=20261212-pf" defer></script>
<script src="/footer.js?v=20261020-premium" defer></script>
</body></html>
`;
}

/* ---------- homepage first screen ---------- */
function homeFirstScreen() {
  const paused = read('qa/templates/home-first-screen.paused.tpl').trimEnd();
  if (!visible) return `${HEAD_START}\n${paused}\n${HEAD_END}`;
  const cards = published.map((product) => catalogCard(product, '')).join('\n') + '\n';
  const chips = [
    `<button class="pf-filter" type="button" data-home-filter="all" aria-pressed="true">الكل <b>${published.length}</b></button>`,
    ...groupByFamily(published).map(({family, items}) => `<button class="pf-filter" type="button" data-home-filter="${family.key}" aria-pressed="false">${esc(family.label)} <b>${items.length}</b></button>`),
  ].join('');
  return `${HEAD_START}
${STATS_META}
<section class="pf-home-top" aria-labelledby="store-title">
<div class="pf-head"><div><span class="pf-eyebrow">منصة المنتجات الرقمية · Digital Execution</span><h1 id="store-title">منتجات جاهزة لشغلك</h1><p class="pf-hero-sub">أنظمة وباكدجات عربية متكاملة تدير شغلك من مكان واحد — سعر واضح ودفعة واحدة، وتشتغل من ملف واحد بدون إنترنت.</p><div class="pf-hero-chips"><span>${published.length} منتجات جاهزة</span><span>تبدأ من 299 جنيه</span><span>دفعة واحدة</span><span>بدون اشتراك شهري</span></div><span class="pf-home-note">سعر واحد، دفعة واحدة</span></div><a class="pf-all" href="/products/">كل المنتجات ←</a></div>
<div class="pf-toolbar" data-home-catalog>
<div class="pf-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.6-3.6"></path></svg><label class="pf-search-label" for="homeCatalogSearch">ابحث في المنتجات</label><input id="homeCatalogSearch" type="search" inputmode="search" autocomplete="off" placeholder="دوّر على منتج أو شغلانة…"><button class="pf-clear" type="button" data-home-clear aria-label="مسح البحث">×</button></div>
<div class="pf-filters" role="group" aria-label="فلترة المنتجات حسب النوع">${chips}</div>
<label class="pf-sort">رتّب<select id="homeCatalogSort" aria-label="ترتيب المنتجات"><option value="featured">المميزة</option><option value="price-asc">السعر: من الأقل</option><option value="price-desc">السعر: من الأعلى</option><option value="name">الاسم</option></select></label>
</div>
<p class="pf-count" aria-live="polite"><span data-home-count>${published.length} منتج</span></p>
<p class="pf-empty" data-home-empty hidden>مفيش منتج مطابق لبحثك. <button type="button" data-home-reset>اعرض الكل</button></p>
<div class="pf-grid" data-home-grid>
${cards}</div>
<dialog class="pf-preview" id="homePreview" aria-labelledby="homePreviewName"><button class="pf-preview-close" type="button" data-preview-close aria-label="إغلاق المعاينة">×</button><div class="pf-preview-media"></div><h2 id="homePreviewName"></h2><p class="pf-preview-line"></p><p class="pf-preview-aud"></p><ul class="pf-card-trust pf-preview-trust"></ul><div class="pf-card-foot"><span class="pf-price pf-preview-price"></span><span class="pf-card-actions"><a class="ds-btn ds-btn--primary pf-preview-order" target="_blank" rel="noopener noreferrer">اطلب على واتساب</a><a class="pf-card-more pf-preview-more">التفاصيل الكاملة</a></span></div></dialog>
</section>
${HEAD_END}`;
}

/* ---------- homepage free-tools region ----------
   Paused: the free Calculator Suite pitch the homepage already carries.
   Open: one short strip, so the products stay the subject of the page. */
function homeFreeTools() {
  if (!visible) return `${FREE_START}\n${read('qa/templates/home-free-tools.paused.tpl').trimEnd()}\n${FREE_END}`;
  return `${FREE_START}
<section class="dept-section landing-free-strip" aria-labelledby="free-tools-title">
<div class="landing-heading"><span class="dept-kicker">قبل ما تشتري</span><h2 id="free-tools-title" class="dept-heading">جرّب أدوات مجانية الأول.</h2><p>حاسبات جاهزة تشتغل من غير حساب ولا تثبيت.</p></div>
<div class="dept-actions"><a class="dept-link primary" href="/tools/">كل الأدوات المجانية</a><a class="dept-link" href="/downloads/Calculator_Suite_Free_v1.2.0.txt" download="Calculator_Suite_Free_v1.2.0.html">حمّل Calculator Suite Free</a></div>
</section>
${FREE_END}`;
}

function homepage(html) {
  let next = html;
  for (const [start, end, render] of [[HEAD_START, HEAD_END, homeFirstScreen], [FREE_START, FREE_END, homeFreeTools]]) {
    const region = new RegExp(`${start}[\\s\\S]*?${end}`);
    if (!region.test(next)) throw new Error(`index.html is missing the ${start} markers`);
    next = next.replace(region, render());
  }
  if (!next.includes(CSS_MARKER)) throw new Error('index.html is missing the first-screen CSS marker');
  // The two faces that carry every headline and price on this page. Preloaded for
  // the same reason the product pages preload them: without it the swap lands after
  // the first paint and the product grid moves under the reader's finger.
  const anyFontPreload = /<link rel="preload" as="font" type="font\/woff2" crossorigin href="\/assets\/fonts\/[^"]*">/g;
  next = next.replace(anyFontPreload, '');
  // Drop every design-system stylesheet, whatever version it carries, then put the
  // current set back once. Matching only the current version left the older ones in
  // place, so each asset bump added four more links and nothing removed them: the
  // live homepage was carrying 48 stylesheet tags, 44 of them stale copies.
  const anyDesignSystemLink = /<link rel="stylesheet" href="\/design-system\/[^"]*">/g;
  next = next.replace(anyDesignSystemLink, '').replace(CSS_MARKER, FONT_PRELOAD + CSS_MARKER + (visible ? CSS_LINKS : ''));
  return next;
}

/* ---------- sitemap ---------- */
function sitemap(xml) {
  const entry = /<url><loc>https:\/\/digital-execution\.cc\/products(?:\/|\/[a-z0-9-]+\/)<\/loc>(?:<lastmod>[^<]*<\/lastmod>)?<\/url>\n?/g;
  let next = xml.replace(entry, '').replace(/\n*<\/urlset>/, '\n</urlset>');
  if (visible) {
    const latest = published.map((product) => product.last_updated).sort().at(-1) || '';
    const rows = published.map((product) => `<url><loc>${SITE}/${product.product_url}</loc><lastmod>${product.last_updated}</lastmod></url>`).join('\n');
    next = next.replace('\n</urlset>', `\n${rows}\n<url><loc>${SITE}/products/</loc><lastmod>${latest}</lastmod></url>\n</urlset>`);
  }
  return next;
}

/* ---------- render ---------- */
export function renderStorefront({commerce = mode.commerceBackend === true} = {}) {
  const files = new Map();
  for (const product of products) {
    // Only products with a real route get a page; registry rows without one keep no route.
    if (product.product_url !== `products/${product.slug}/`) continue;
    if (!visible && !fs.existsSync(path.join(root, `products/${product.slug}/index.html`))) continue;
    files.set(`products/${product.slug}/index.html`, !visible ? pauseNotice() : product.status === 'published' ? productPage(product, {commerce}) : productUnavailable(product));
  }
  files.set('products/index.html', visible ? catalogPage(published) : pauseNotice());
  files.set('index.html', homepage(read('index.html')));
  for (const [file, html] of files) files.set(file, addOwnershipMeta(html));
  files.set('sitemap.xml', sitemap(read('sitemap.xml')));
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes('--write');
  const changes = [];
  for (const [file, next] of renderStorefront()) {
    const target = path.join(root, file);
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    if (current === next) continue;
    changes.push(file);
    if (write) fs.writeFileSync(target, next);
  }
  const state = visible ? 'products visible' : 'products paused';
  console.log(`${write ? 'Rendered' : 'Storefront drift'}: ${changes.length} files (${state})${changes.length ? '\n' + changes.join('\n') : ''}`);
  if (!write && changes.length) process.exitCode = 1;
}
