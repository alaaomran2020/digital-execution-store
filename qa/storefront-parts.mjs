// Shared storefront parts: one product card, one media block, one family map.
// Both the renderer (storefront-build.mjs) and the registry sync
// (sync-storefront.mjs) build their cards here, so a card looks the same
// everywhere and the two paths can never drift apart.
import fs from 'node:fs';
import zlib from 'node:zlib';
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
// Blank means the file itself carries no picture: a flat fill or a two-colour
// gradient. File size is not a safe test, because a dense dark dashboard
// compresses to fewer bytes per pixel than a pale placeholder. So sample the
// pixels: decode the PNG, walk a grid across it, and count distinct colours and
// their spread. Anything the decoder cannot read falls back to the size test.
function samplePng(bytes) {
  try {
    let pos = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
    const idat = [];
    while (pos < bytes.length) {
      const len = bytes.readUInt32BE(pos);
      const type = bytes.subarray(pos + 4, pos + 8).toString();
      const data = bytes.subarray(pos + 8, pos + 8 + len);
      if (type === 'IHDR') {
        width = data.readUInt32BE(0); height = data.readUInt32BE(4);
        bitDepth = data[8]; colorType = data[9];
        if (data[12] !== 0) return null;
      } else if (type === 'IDAT') idat.push(data);
      else if (type === 'IEND') break;
      pos += 12 + len;
    }
    if (bitDepth !== 8 || ![0, 2, 4, 6].includes(colorType)) return null;
    const channels = {0: 1, 2: 3, 4: 2, 6: 4}[colorType];
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const stride = width * channels;
    const out = Buffer.alloc(stride * height);
    const paeth = (a, b, c) => {
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    };
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (stride + 1)];
      const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
      for (let x = 0; x < stride; x++) {
        const a = x >= channels ? out[y * stride + x - channels] : 0;
        const b = y > 0 ? out[(y - 1) * stride + x] : 0;
        const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels] : 0;
        let v = line[x];
        if (filter === 1) v += a;
        else if (filter === 2) v += b;
        else if (filter === 3) v += (a + b) >> 1;
        else if (filter === 4) v += paeth(a, b, c);
        out[y * stride + x] = v & 0xff;
      }
    }
    const colours = new Set();
    const lum = [];
    const stepX = Math.max(1, Math.floor(width / 40));
    const stepY = Math.max(1, Math.floor(height / 26));
    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        const i = y * stride + x * channels;
        const r = out[i], g = channels >= 3 ? out[i + 1] : out[i], bl = channels >= 3 ? out[i + 2] : out[i];
        colours.add(`${r >> 3},${g >> 3},${bl >> 3}`);
        lum.push(0.2126 * r + 0.7152 * g + 0.0722 * bl);
      }
    }
    const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
    const sd = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
    return {colours: colours.size, sd};
  } catch {
    return null;
  }
}
// A real screenshot carries detail: many distinct colours and a wide spread of
// brightness. A placeholder is one or two colours with almost no spread.
export const imageIsBlank = (file) => {
  const meta = imageMeta(file);
  if (!meta || !meta.width || !meta.height) return true;
  let bytes;
  try { bytes = fs.readFileSync(path.join(root, file)); } catch { return true; }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    const sample = samplePng(bytes);
    if (sample) return sample.colours < 12 || sample.sd < 6;
  }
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
  // The real pixel size of this cover, so the box is the right shape before the
  // file arrives. A fixed 1200x750 told the browser a ratio three products do not
  // have (1920x954 and 1536x1024), which is a layout shift on every load.
  const meta = imageMeta(product.image);
  const dims = meta && meta.width && meta.height ? ` width="${meta.width}" height="${meta.height}"` : '';
  const img = `<img src="${src}" alt="${esc(product.name)}"${size === 'hero' ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"${dims}>`;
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

/* ---------- Arabic counts ----------
   Arabic agrees the counted noun with the number: one, two (dual), three to ten
   (plural), eleven and up (singular accusative). A card that prints "5 جزء"
   reads as a machine translation, so every count goes through here. */
export const arabicCount = (count, {one, two, few, many}) => {
  const n = Number(count) || 0;
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
};
const partsLabel = (count) => arabicCount(count, {one: 'جزء واحد', two: 'جزئين', few: 'أجزاء', many: 'جزءًا'});

/* ---------- related guides ----------
   The guides answer the question a buyer has before paying; the product is the
   ready-made answer. Each published product names the guides that belong to it,
   and each of those guides links back. Only guides whose product is on sale are
   paired, so a paused product is never advertised from an article. */
export const RELATED_GUIDES = {
  'restock-desk': ['reorder-point', 'stockout-prevention', 'inventory-management-small-shops'],
  'inventory-system': ['inventory-tracking-template', 'inventory-counting', 'slow-moving-inventory'],
  'sales-invoicing-system': ['accounting-workflow-small-business'],
  'expenses-profit-system': ['accounting-workflow-small-business'],
  'wholesale-accounts-system': ['accounting-workflow-small-business'],
  'business-excel-bundle': ['accounting-workflow-small-business', 'inventory-management-small-shops'],
  'freelancer-business-os': ['freelancer-management'],
  'social-seller-ecommerce-os': ['online-orders-inventory'],
  'professional-services-office-os': ['professional-services-office-workflow'],
  'business-os-unified': ['freelancer-management', 'online-orders-inventory', 'professional-services-office-workflow'],
};
// The guide's own headline, read from the page that owns it, so a product page
// never carries a second copy of a title that could drift.
export const guideTitle = (slug) => {
  try {
    const html = fs.readFileSync(path.join(root, 'guides', slug, 'index.html'), 'utf8');
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '';
    return h1.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
};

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
    parts ? `جواه ${partsLabel(parts)}` : '',
    product.delivery?.includes_updates ? 'تحديثات مجانية' : '',
    product.demo_url ? 'ديمو متاح' : '',
    'رابط تحميل بعد تأكيد التحويل',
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
