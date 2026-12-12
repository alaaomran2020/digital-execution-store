// Shared storefront parts: one product card, one media block, one family map.
// Both the renderer (storefront-build.mjs) and the registry sync
// (sync-storefront.mjs) build their cards here, so a card looks the same
// everywhere and the two paths can never drift apart.
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://digital-execution.cc';
const WHATSAPP = '201011673107';
// THE single place a product becomes an order. The price passed here is the
// same value the page prints, so the message and the page cannot disagree.
export const orderUrl = (product, price) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
  `أهلاً، عايز أطلب: ${product.name}\nالسعر: ${price} جنيه\n${SITE}/${product.product_url}`,
)}`;

const root = process.cwd();
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/* ---------- product families ----------
   How these products actually sell: a bundle collects one profession's tools,
   an OS runs one activity end to end, a standalone program does one job.
   The family comes from identity.product_type, so no product list lives in code. */
export const FAMILIES = [
  {key: 'bundle', label: 'باكجات مهنية جاهزة', note: 'حزمة أدوات كاملة لمهنة واحدة', test: (type) => /_bundle$/.test(type)},
  {key: 'os', label: 'أنظمة تشغيل شغلك', note: 'نظام واحد يدير النشاط من أوله لآخره', test: (type) => /_os$/.test(type)},
  {key: 'software', label: 'برامج جاهزة', note: 'برنامج مستقل يشتغل على جهازك', test: (type) => /software/.test(type)},
];
export const OTHER_FAMILY = {key: 'other', label: 'منتجات أخرى', note: '', test: () => false};
export const familyOf = (product) => {
  const type = String(product.identity?.product_type || '');
  return FAMILIES.find((family) => family.test(type)) || OTHER_FAMILY;
};
export const groupByFamily = (list) => {
  const groups = [];
  for (const family of [...FAMILIES, OTHER_FAMILY]) {
    const items = list.filter((product) => familyOf(product).key === family.key);
    if (items.length) groups.push({family, items});
  }
  return groups;
};

/* ---------- images ----------
   Two problems exist in the registry images today: some are flat blank files
   with no detail, and some are multi-megabyte PNGs. A blank image gets the brand
   cover instead of an empty frame; a heavy one uses a WebP sibling when
   assets/opt/ carries one. Neither path invents product content. */
export const imageMeta = (file) => {
  try {
    const bytes = fs.readFileSync(path.join(root, file));
    if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      return {bytes: bytes.length, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
    }
    if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') {
      const chunk = bytes.subarray(12, 16).toString();
      if (chunk === 'VP8X') return {bytes: bytes.length, width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3)};
      if (chunk === 'VP8L') { const bits = bytes.readUInt32LE(21); return {bytes: bytes.length, width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff)}; }
      if (chunk === 'VP8 ') return {bytes: bytes.length, width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff};
    }
  } catch { /* missing or unreadable file */ }
  return null;
};
// A real screenshot carries detail, so it needs far more than a tenth of a byte
// per pixel. A flat single-colour file needs almost nothing.
export const imageIsBlank = (file) => {
  const meta = imageMeta(file);
  if (!meta || !meta.width || !meta.height) return true;
  return meta.bytes / (meta.width * meta.height) < 0.1;
};
export const optimized = (product, size) => {
  const file = `assets/opt/${product.slug}-${size}.webp`;
  return fs.existsSync(path.join(root, file)) ? file : null;
};

export function media(product, prefix, size) {
  const src = `${prefix}${esc(product.image)}`;
  const blank = imageIsBlank(product.image);
  const small = optimized(product, size);
  const img = `<img src="${src}" alt="${esc(product.name)}"${size === 'hero' ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" width="1200" height="750">`;
  const picture = small && !blank ? `<picture><source type="image/webp" srcset="${prefix}${small}">${img}</picture>` : img;
  // On a card the title right below already says the name, so the cover carries
  // the field instead of repeating it. The product page hero keeps the name.
  const coverLabel = size === 'hero' ? `<b>${esc(product.name)}</b><small>${esc(product.category || '')}</small>` : `<small>${esc(fieldOf(product).label)}</small>`;
  const cover = blank ? `<span class="pf-cover" data-family="${familyOf(product).key}">${coverLabel}</span>` : '';
  const tag = !blank ? `<span class="pf-card-tag">${esc(fieldOf(product).label)}</span>` : '';
  return `${picture}${cover}${tag}`;
}


/* ---------- buyer-facing field ----------
   The registry names each product's field in `category` and `market.audience`.
   These rules shorten those words to a label a buyer recognises ("قانون",
   "عيادات"). They only rewrite wording that is already in the registry; an
   unknown field falls through to the category string itself, so a new product
   never needs a code change. */
export const FIELD_RULES = [
  {key: 'accounting', label: 'محاسبة', test: /محاسب/},
  {key: 'legal', label: 'قانون', test: /قانون|محام/},
  {key: 'agriculture', label: 'زراعة', test: /زراع/},
  {key: 'teaching', label: 'تعليم', test: /تعليم|مدرس|معلم/},
  {key: 'clinics', label: 'عيادات', test: /عياد|مركز طبي|طبي/},
  {key: 'design', label: 'تصميم', test: /تصميم|مصمم/},
  {key: 'offices', label: 'مكاتب خدمات', test: /مكاتب|خدمات مهنية/},
  {key: 'commerce', label: 'تجارة وبيع', test: /تجارة|بيع|متجر|سوشيال/},
  {key: 'freelance', label: 'عمل حر', test: /عمل حر|مستقل/},
];
export const fieldOf = (product) => {
  const text = [product.category, ...(product.market?.audience || [])].filter(Boolean).join(' ');
  const rule = FIELD_RULES.find((item) => item.test.test(text));
  return rule ? {key: rule.key, label: rule.label} : {key: 'other', label: String(product.category || 'منتجات')};
};

/* ---------- one site header for the whole site ----------
   Same markup and classes header.js renders, so the store pages and the rest of
   the site share one header. Rendered at build time, which is why the catalogue
   link can be present only while the store is open. */
export function siteHeader({links, cta}) {
  const nav = links.map(([href, label, extra = '']) => `<a href="${href}"${extra}>${label}</a>`).join('');
  return `<header class="site-header-shell">
<div class="site-announcement"><span>أدوات عملية. أفكار واضحة. تنفيذ يليق بشغلك.</span><span lang="en" dir="ltr">MADE FOR YOUR NEXT STEP</span></div>
<div class="site-header-nav">
<a class="site-header-brand" href="/"><span class="site-header-brand-mark" aria-hidden="true">DE</span><span class="site-header-brand-text"><strong lang="en" dir="ltr">Digital Execution</strong><small lang="ar" dir="rtl">أدوات رقمية وخدمات تصميم</small></span></a>
<nav class="site-header-links" aria-label="التنقل الرئيسي">${nav}</nav>
<div class="site-header-actions"><a class="site-header-cta" href="${cta[0]}"${cta[2] || ''}>${cta[1]}</a><button class="site-header-menu-btn" type="button" aria-expanded="false" aria-controls="siteHeaderMobile" aria-label="فتح القائمة">☰</button></div>
</div>
<nav class="site-header-mobile" id="siteHeaderMobile" aria-label="قائمة الهاتف" hidden>${nav}</nav>
</header>`;
}

const attributes = (product) => ({
  'data-product-slug': product.slug,
  'data-product-version': product.version,
  'data-product-price': product.price,
  'data-product-currency': product.currency,
  'data-product-status': product.status,
  'data-published-version': product.lifecycle.published_version,
  'data-last-updated': product.last_updated,
});
const attrs = (product) => Object.entries(attributes(product)).map(([key, value]) => `${key}="${esc(value)}"`).join(' ');

// The card answers five things from the registry and nothing else: what it
// solves, who it is for, what is inside, the price, one action. A line with no
// registry data behind it is left out rather than filled with a guess.
export function catalogCard(product, prefix = '../') {
  const href = `${prefix}${esc(product.product_url)}`;
  const search = [product.name, product.short_description, product.category, ...(product.market?.audience || []), product.slug].filter(Boolean).join(' ');
  const problem = product.offer?.outcome || product.short_description || '';
  const audience = (product.market?.audience || []).filter(Boolean).slice(0, 2);
  const parts = (product.offer?.contents || []).length;
  const trust = [
    parts ? `جواه ${parts} جزء` : '',
    product.delivery?.update_policy ? 'تحديثات مجانية' : '',
    product.demo_url ? 'ديمو متاح' : '',
    'التسليم على واتساب',
  ].filter(Boolean).map((label) => `<li>${esc(label)}</li>`).join('');
  const blankCover = imageIsBlank(product.image);
  return `<article class="pf-card" data-product-card data-cover="${blankCover ? 'blank' : 'photo'}" data-family="${familyOf(product).key}" data-field="${fieldOf(product).key}" data-search="${esc(search)}" ${attrs(product)}>
<div class="pf-card-media">${media(product, prefix, 'card')}</div>
<div class="pf-card-body"><h2 class="pf-card-name"><a href="${href}" data-track="product_click" data-product-slug="${esc(product.slug)}" data-source="products" data-cta-location="catalog_card">${esc(product.name)}</a></h2>
${problem ? `<p class="pf-card-line">${esc(problem)}</p>` : ''}
${audience.length ? `<p class="pf-card-aud">${esc(audience.join(' · '))}</p>` : ''}
${trust ? `<ul class="pf-card-trust">${trust}</ul>` : ''}
<span class="pf-card-proof" data-proof-slug="${esc(product.slug)}" hidden></span>
<div class="pf-card-foot"><span class="pf-price">${product.price} جنيه</span><span class="pf-card-actions"><a class="ds-btn ds-btn--primary pf-card-cta" href="${orderUrl(product, product.price)}" target="_blank" rel="noopener noreferrer" data-track="product_whatsapp_click" data-product-slug="${esc(product.slug)}" data-source="products" data-cta-location="catalog_card">اطلب على واتساب</a><a class="pf-card-more" href="${href}" data-track="product_click" data-product-slug="${esc(product.slug)}" data-source="products" data-cta-location="catalog_card">التفاصيل</a></span></div></div></article>`;
}
