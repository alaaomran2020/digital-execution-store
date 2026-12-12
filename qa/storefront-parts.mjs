// Shared storefront parts: one product card, one media block, one family map.
// Both the renderer (storefront-build.mjs) and the registry sync
// (sync-storefront.mjs) build their cards here, so a card looks the same
// everywhere and the two paths can never drift apart.
import fs from 'node:fs';
import path from 'node:path';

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
  const cover = blank ? `<span class="pf-cover" data-family="${familyOf(product).key}"><b>${esc(product.name)}</b><small>${esc(product.category || '')}</small></span>` : '';
  const tag = !blank && product.category ? `<span class="pf-card-tag">${esc(product.category)}</span>` : '';
  return `${picture}${cover}${tag}`;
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

export function catalogCard(product, prefix = '../') {
  const href = `${prefix}${esc(product.product_url)}`;
  const search = [product.name, product.short_description, product.category, ...(product.market?.audience || []), product.slug].filter(Boolean).join(' ');
  return `<article class="pf-card" data-product-card data-family="${familyOf(product).key}" data-search="${esc(search)}" ${attrs(product)}>
<div class="pf-card-media">${media(product, prefix, 'card')}</div>
<div class="pf-card-body"><h2 class="pf-card-name"><a href="${href}" data-track="product_click" data-product-slug="${esc(product.slug)}" data-source="products" data-cta-location="catalog_card">${esc(product.name)}</a></h2><p class="pf-card-line">${esc(product.short_description || product.offer?.outcome || '')}</p>
<div class="pf-card-foot"><span class="pf-price">${product.price} جنيه</span><a class="ds-btn ds-btn--primary pf-card-cta" href="${href}" data-track="product_click" data-product-slug="${esc(product.slug)}" data-source="products" data-cta-location="catalog_card">شوف المنتج</a></div></div></article>`;
}
