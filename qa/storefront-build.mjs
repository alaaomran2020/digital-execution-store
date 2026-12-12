// Renders the store's product surfaces from data/products.json.
//
// One flag decides what a visitor sees: data/storefront-mode.json -> productsVisible.
//   false -> the reversible pause notices that are on the site today (no change).
//   true  -> the product-first storefront: catalog grid, product pages, and the
//            homepage first screen, all built from the registry.
//
// Nothing here flips the flag. The owner opens the store by changing it; this
// script then renders exactly what that decision means. Run without --write to
// check for drift (CI does this in both modes).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {catalogCard,visible as syncVisible} from './sync-storefront.mjs';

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
const WA = '201011673107';
const HEAD_START = '<!-- storefront:first-screen:start -->';
const HEAD_END = '<!-- storefront:first-screen:end -->';
const CSS_MARKER = '<!-- storefront:first-screen:css -->';
const CSS_LINKS = '<link rel="stylesheet" href="/design-system/tokens.css"><link rel="stylesheet" href="/design-system/components.css"><link rel="stylesheet" href="/design-system/product-first.css">';

const products = JSON.parse(read('data/products.json'));
const mode = JSON.parse(read('data/storefront-mode.json'));
const visible = mode.productsVisible === true;
const published = products.filter((product) => product.status === 'published');
const release = (product) => `<span data-registry-release>الإصدار ${product.version} · آخر تحديث <time datetime="${product.last_updated}">${dateText(product.last_updated)}</time></span>`;

const pauseNotice = () => read('qa/templates/pause-notice.tpl');

/* ---------- product page ---------- */

function productPage(product) {
  const name = esc(product.name);
  const line = esc(product.short_description || product.offer?.outcome || '');
  const url = `${SITE}/${product.product_url}`;
  const price = product.price;
  const list = product.commerce?.list_price;
  const savings = product.commerce?.savings;
  const demo = product.demo_url
    ? `<a class="ds-btn" href="${esc(product.demo_url)}" target="_blank" rel="noopener noreferrer" data-track="demo_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="hero">جرّب النسخة التجريبية</a>`
    : '';
  const facts = (product.market?.differentiation || []).slice(0, 4).map((item) => `<li>${esc(item)}</li>`).join('');
  const contents = (product.offer?.contents || []).map((item) => `<li>${esc(item)}</li>`).join('');
  const limits = (product.offer?.limitations || []).map((item) => `<li>${esc(item)}</li>`).join('');
  const previews = (product.trust?.previews || []).filter(Boolean);
  const gallery = previews.length > 1
    ? `<details class="pf-details"><summary>صور من المنتج</summary><div class="pf-gallery">${previews.map((shot, index) => `<button type="button" data-lightbox="../../${esc(shot)}" aria-label="تكبير صورة ${index + 1}"><img src="../../${esc(shot)}" alt="${name} - صورة ${index + 1}" loading="lazy" decoding="async"></button>`).join('')}</div></details>`
    : '';
  const lightbox = previews.length > 1
    ? `<div class="pf-lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-label="تكبير صورة المنتج"><button class="pf-lightbox-close" id="lightboxClose" type="button" aria-label="إغلاق الصورة">×</button><img id="lightboxImage" alt=""></div>`
    : '';
  const billing = product.commerce?.billing === 'one_time' ? `لأ. ${price} جنيه مرة واحدة.` : `طريقة الدفع: ${product.commerce?.billing || 'حسب صفحة الدفع'}.`;
  const license = product.trust?.license || {};
  const faq = [
    ['إزاي أستلم المنتج؟', product.delivery?.channel ? `التسليم عبر ${product.delivery.channel} بعد تأكيد الدفع.` : ''],
    ['فيه اشتراك شهري؟', billing],
    ['التحديثات؟', product.delivery?.update_policy || ''],
    ['الترخيص؟', license.type ? (license.resell_allowed ? `ترخيص ${license.type}، ويسمح بإعادة البيع.` : `ترخيص ${license.type}، وإعادة البيع أو التوزيع غير مسموح.`) : ''],
    ['الدعم؟', product.trust?.support_policy || ''],
  ].filter(([, answer]) => answer);
  const waText = encodeURIComponent(`مرحبًا، أريد شراء ${product.name} من Digital Execution.`);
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
  const nav = `<details class="mobile-menu"><summary class="menu-toggle" aria-label="فتح قائمة التنقل">☰</summary><nav class="mobile-nav" aria-label="قائمة الهاتف"><a href="/products/">كل المنتجات</a><a href="#buy">السعر</a><a href="#more">التفاصيل</a></nav></details>`;

  return syncVisible(`<!doctype html>
<html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f8faff">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="author" content="Digital Execution">
<link rel="icon" type="image/svg+xml" href="../../favicon/favicon.svg">
<title>${name} | Digital Execution</title>
<meta name="description" content="${line}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="ar-EG" href="${url}">
<meta property="og:type" content="product"><meta property="og:locale" content="ar_EG">
<meta property="og:title" content="${name}"><meta property="og:description" content="${line}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/${esc(product.image)}">
<meta property="og:site_name" content="Digital Execution">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="../../design-system/tokens.css">
<link rel="stylesheet" href="../../design-system/components.css">
<link rel="stylesheet" href="../../design-system/product-first.css">
<link rel="stylesheet" href="/header.css?v=20261020-premium"><link rel="stylesheet" href="/footer.css?v=20261020-premium">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head><body class="ds-page" data-page="product" data-product-slug="${esc(product.slug)}" data-product-name="${name}" data-product-version="${esc(product.version)}" data-product-price="${price}" data-product-currency="${esc(product.currency)}" data-list-price="${esc(list)}" data-savings="${esc(savings)}" data-product-status="${esc(product.status)}" data-published-version="${esc(product.lifecycle?.published_version)}" data-last-updated="${esc(product.last_updated)}">
<header class="pf-topbar"><div class="pf-nav-inner">
<a class="pf-brand" href="/"><span class="pf-brand-mark" aria-hidden="true">DE</span><span>Digital Execution</span></a>
<div class="pf-nav-buy"><a class="ds-btn ds-btn--primary" href="#buy" data-track="buy_intent_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="header">اشترِ — ${price} جنيه</a>${nav}</div>
</div></header>
<main id="main">
<section class="pf-hero"><div class="ds-container pf-hero-grid">
<figure class="pf-media"><img src="../../${esc(product.image)}" alt="${name}" fetchpriority="high" decoding="async"></figure>
<div class="pf-hero-copy">
<span class="ds-eyebrow">${esc(product.category)} · منتج رقمي</span>
<h1>${name}</h1>
<p class="pf-hero-lead">${line}</p>
<div class="pf-hero-price"><strong>${price} جنيه</strong><s>${money(list)} جنيه</s><span class="pf-save">وفّر ${savings} جنيه</span></div>
<div class="ds-actions pf-hero-actions"><a class="ds-btn ds-btn--primary" href="#buy" data-track="buy_intent_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="hero">اشترِ الآن — ${price} جنيه</a>${demo}</div>
${facts ? `<ul class="pf-facts">${facts}</ul>` : ''}
</div>
</div></section>
<section class="ds-section pf-buy" id="buy"><div class="ds-container pf-buy-grid">
<div>
<h2>الشراء والدفع</h2>
<ol class="pf-steps"><li>حوّل ${price} جنيه على فودافون كاش.</li><li>ابعت صورة أو رقم العملية على واتساب.</li><li>بعد تأكيد الدفع يوصلك رابط النسخة على واتساب.</li></ol>
<div class="pf-pay"><small>Vodafone Cash</small><strong data-payment-number>${PHONE}</strong><button id="copyBtn" class="ds-btn" type="button" data-track="copy_payment_number" data-source="product_page" data-cta-location="checkout">نسخ الرقم</button></div>
<p class="pf-release">${release(product)}</p>
</div>
<div class="pf-buy-cta">
<a id="waBtn" class="ds-btn ds-btn--primary pf-wa" href="https://wa.me/${WA}?text=${waText}" target="_blank" rel="noopener noreferrer" data-track="product_whatsapp_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="checkout">اشترِ ${name} — ${price} جنيه</a>
<p class="ds-small">مش بنطلب PIN أو OTP. احتفظ بنسخة من ملف المنتج بعد التحميل.</p>
</div>
</div></section>
<section class="ds-section pf-more purchase-facts-section" id="more"><div class="ds-container">
<h2 class="pf-more-title">تفاصيل أكتر</h2>
${contents ? `<details class="pf-details"><summary>اللي بيوصلك</summary><ul>${contents}</ul></details>` : ''}
${limits || product.trust?.support_policy ? `<details class="pf-details"><summary>الحدود والترخيص</summary>${limits ? `<ul>${limits}</ul>` : ''}${product.trust?.support_policy ? `<p>${esc(product.trust.support_policy)}</p>` : ''}</details>` : ''}
${product.offer?.mechanism ? `<details class="pf-details"><summary>بيشتغل إزاي</summary><p>${esc(product.offer.mechanism)}</p></details>` : ''}
${gallery}
${faq.length ? `<details class="pf-details"><summary>أسئلة سريعة</summary><dl>${faq.map(([question, answer]) => `<dt>${esc(question)}</dt><dd>${esc(answer)}</dd>`).join('')}</dl></details>` : ''}
</div></section>
<section class="ds-section"><div class="ds-container pf-next"><a class="ds-btn ds-btn--ghost" href="/products/">كل المنتجات</a></div></section>
</main>
<div class="pf-mobilebar"><div><small>${name}</small><strong>${price} جنيه</strong></div><a href="#buy" data-track="buy_intent_click" data-product-slug="${esc(product.slug)}" data-source="product_page" data-cta-location="mobile_sticky">اشترِ</a></div>
${lightbox}
<footer></footer>
<script src="../../script.js?v=20261212-pf" defer></script>
<script src="/footer.js?v=20261020-premium" defer></script>
<script src="/header.js?v=20261020-premium" defer></script>
</body></html>
`, product, product.slug !== 'business-bundle');
}

/* ---------- catalog page ---------- */

function catalogPage(list) {
  const url = `${SITE}/products/`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'منتجات Digital Execution',
    numberOfItems: list.length,
    itemListElement: list.map((product, index) => ({'@type': 'ListItem', position: index + 1, url: `${SITE}/${product.product_url}`, name: product.name})),
  };
  const cards = list.map((product) => catalogCard(product, '../')).join('\n') + '\n';
  const nav = `<details class="mobile-menu"><summary class="menu-toggle" aria-label="فتح قائمة التنقل">☰</summary><nav class="mobile-nav" aria-label="قائمة الهاتف"><a href="/">الرئيسية</a><a href="/tools/">الأدوات المجانية</a><a href="/services/">الخدمات</a></nav></details>`;
  return `<!doctype html>
<html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f8faff">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="author" content="Digital Execution">
<link rel="icon" type="image/svg+xml" href="../favicon/favicon.svg">
<title>المنتجات | Digital Execution</title>
<meta name="description" content="منتجات Digital Execution الرقمية: أنظمة جاهزة بسعر واضح ودفعة واحدة.">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="ar-EG" href="${url}">
<meta property="og:type" content="website"><meta property="og:locale" content="ar_EG">
<meta property="og:title" content="المنتجات | Digital Execution"><meta property="og:description" content="منتجات Digital Execution الرقمية: أنظمة جاهزة بسعر واضح ودفعة واحدة.">
<meta property="og:url" content="${url}"><meta property="og:site_name" content="Digital Execution">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="../design-system/tokens.css">
<link rel="stylesheet" href="../design-system/components.css">
<link rel="stylesheet" href="../design-system/product-first.css">
<link rel="stylesheet" href="/header.css?v=20261020-premium"><link rel="stylesheet" href="/footer.css?v=20261020-premium">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head><body class="ds-page" data-page="product_list">
<header class="pf-topbar"><div class="pf-nav-inner">
<a class="pf-brand" href="/"><span class="pf-brand-mark" aria-hidden="true">DE</span><span>Digital Execution</span></a>
<div class="pf-nav-buy"><a class="ds-btn ds-btn--primary" href="/tools/" data-cta-location="header">الأدوات المجانية</a>${nav}</div>
</div></header>
<main id="main">
<section class="pf-catalog"><div class="ds-container">
<div class="pf-head"><h1>المنتجات</h1>
<div class="pf-search" data-catalog-search><label class="pf-search-label" for="catalogSearch">ابحث</label><input id="catalogSearch" type="search" inputmode="search" autocomplete="off" placeholder="محاسب، مخزون، عيادة..."></div>
</div>
<p class="pf-count" id="catalogSearchStatus" aria-live="polite"><span data-catalog-count>${list.length} منتج</span></p>
<p class="pf-count" data-catalog-empty hidden>مفيش منتج مطابق. جرّب كلمة أبسط.</p>
<div class="pf-grid">
${cards}</div>
</div></section>
</main>
<footer></footer>
<script src="../script.js?v=20261212-pf" defer></script>
<script src="/footer.js?v=20261020-premium" defer></script>
<script src="/header.js?v=20261020-premium" defer></script>
</body></html>
`;
}

/* ---------- homepage first screen ---------- */

function homeFirstScreen() {
  const paused = read('qa/templates/home-first-screen.paused.tpl').trimEnd();
  if (!visible) return `${HEAD_START}\n${paused}\n${HEAD_END}`;
  const cards = published.map((product) => catalogCard(product, '')).join('\n') + '\n';
  return `${HEAD_START}
<section class="pf-home-top" aria-labelledby="store-title">
<div class="pf-head"><h2 id="store-title">منتجات جاهزة</h2><a class="pf-all" href="/products/">كل المنتجات ←</a></div>
<div class="pf-grid">
${cards}</div>
</section>
${HEAD_END}`;
}

function homepage(html) {
  const region = new RegExp(`${HEAD_START}[\\s\\S]*?${HEAD_END}`);
  let next = html;
  if (!region.test(next)) throw new Error('index.html is missing the first-screen markers');
  next = next.replace(region, homeFirstScreen());
  if (!next.includes(CSS_MARKER)) throw new Error('index.html is missing the first-screen CSS marker');
  next = next.replaceAll(CSS_LINKS, '').replace(CSS_MARKER, CSS_MARKER + (visible ? CSS_LINKS : ''));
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

export function renderStorefront() {
  const files = new Map();
  for (const product of products) {
    // Only products with a real route get a page; registry rows without one keep no route.
    if (product.product_url !== `products/${product.slug}/`) continue;
    if (!visible && !fs.existsSync(path.join(root, `products/${product.slug}/index.html`))) continue;
    files.set(`products/${product.slug}/index.html`, visible && product.status === 'published' ? productPage(product) : pauseNotice());
  }
  files.set('products/index.html', visible ? catalogPage(published) : pauseNotice());
  files.set('index.html', homepage(read('index.html')));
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
