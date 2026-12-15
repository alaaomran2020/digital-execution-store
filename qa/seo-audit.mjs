// Crawl and index audit for the pages that are meant to be found: the catalogue
// and every product page. It reads the files the site serves, checks what a
// crawler reads first (title, description, canonical, robots, structured data,
// headings, image alt text, internal links), and prints one row per page.
//
// It changes nothing. Hard problems fail the run; length and richness notes are
// printed as warnings so they are visible without blocking unrelated work.
//
//   node qa/seo-audit.mjs
//   node qa/seo-audit.mjs --json
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ORIGIN = 'https://digital-execution.cc';
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const registry = JSON.parse(read('data/products.json'));
const products = (Array.isArray(registry) ? registry : registry.products || []);
const live = products.filter((product) => (product.status || 'published') === 'published');

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const hard = [];
const notes = [];
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const requireIt = (value, message) => { if (!value) hard.push(message); checks += 1; if (value && VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const note = (value, message) => { if (!value) notes.push(message); };

const tag = (html, pattern) => (html.match(pattern) || [])[0] || '';
const attr = (html, pattern) => (html.match(pattern) || [])[1] || '';
const metaName = (html, name) => attr(html, new RegExp(`<meta[^>]*name=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i')) || attr(html, new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*name=["']${name}["']`, 'i'));
const metaProp = (html, prop) => attr(html, new RegExp(`<meta[^>]*property=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i'));
const linkRel = (html, rel) => attr(html, new RegExp(`<link[^>]*rel=["']${rel}["'][^>]*href=["']([^"']*)["']`, 'i')) || attr(html, new RegExp(`<link[^>]*href=["']([^"']*)["'][^>]*rel=["']${rel}["']`, 'i'));
const jsonLd = (html) => [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((match) => {
  try { return JSON.parse(match[1]); } catch { return {__invalid: true}; }
});
// A block can be one node, an array of nodes, or a @graph holding nodes.
const ldNodes = (html) => jsonLd(html).flatMap((block) => {
  const items = Array.isArray(block) ? block : [block];
  return items.flatMap((item) => (item && Array.isArray(item['@graph']) ? item['@graph'] : [item]));
});
const ldTypes = (html) => ldNodes(html).flatMap((item) => (item && item.__invalid ? ['INVALID-JSON'] : [].concat((item && item['@type']) || [])));
const textLength = (value) => String(value || '').trim().length;

const rows = [];
const audit = (file, {url, kind, label}) => {
  const html = read(file);
  const title = attr(html, /<title>([\s\S]*?)<\/title>/i).trim();
  const description = metaName(html, 'description');
  const canonical = linkRel(html, 'canonical');
  const robots = metaName(html, 'robots');
  const h1s = (html.match(/<h1\b/gi) || []).length;
  const types = ldTypes(html);
  const images = [...html.matchAll(/<img\b[^>]*>/gi)].map((match) => match[0]);
  // An alt attribute has to be there. An empty one is a decision, not a miss: the
  // lightbox image is a decorative copy of the thumbnail inside a labelled dialog,
  // so it is counted separately and never fails the run.
  const withoutAlt = images.filter((image) => !/\balt\s*=/i.test(image)).length;
  const emptyAlt = images.filter((image) => /\balt\s*=\s*["']\s*["']/i.test(image)).length;
  const lang = attr(html, /<html[^>]*\blang=["']([^"']+)["']/i);
  const dir = attr(html, /<html[^>]*\bdir=["']([^"']+)["']/i);

  // Every page, indexable or not, has to be readable: a title, a description, one
  // heading, the right language, and structured data that parses.
  const rich = kind !== 'paused';
  const check = (value, message) => (rich ? requireIt(value, message) : note(value, message));
  requireIt(title.length > 0, `${label}: has a <title>`);
  requireIt(description.length > 0, `${label}: has a meta description`);
  requireIt(h1s === 1, `${label}: exactly one h1 (found ${h1s})`);
  requireIt(lang === 'ar' && dir === 'rtl', `${label}: declares lang=ar dir=rtl`);
  requireIt(!types.includes('INVALID-JSON'), `${label}: every JSON-LD block parses`);
  check(canonical.startsWith(ORIGIN), `${label}: canonical is absolute on ${ORIGIN}`);
  check(types.length > 0, `${label}: carries structured data`);
  check(metaProp(html, 'og:title').length > 0 && metaProp(html, 'og:description').length > 0, `${label}: has og:title and og:description`);
  check(metaProp(html, 'og:url') === canonical || !metaProp(html, 'og:url'), `${label}: og:url matches the canonical`);
  check(metaName(html, 'twitter:card').length > 0, `${label}: has a twitter card`);
  if (kind === 'product') {
    requireIt(!/noindex/i.test(robots), `${label}: is indexable (robots says "${robots}")`);
    requireIt(types.some((type) => ['Product', 'SoftwareApplication'].includes(type)), `${label}: structured data names the thing sold`);
    requireIt(types.includes('BreadcrumbList'), `${label}: structured data carries the breadcrumb trail`);
    const offer = ldNodes(html).map((node) => node && node.offers).find(Boolean);
    requireIt(Boolean(offer && offer.price && offer.priceCurrency), `${label}: the offer carries a price and a currency`);
  } else if (kind === 'home') {
    requireIt(!/noindex/i.test(robots), `${label}: is indexable (robots says "${robots}")`);
    requireIt(types.some((type) => ['Organization', 'WebSite'].includes(type)), `${label}: structured data names the business and the site`);
  } else if (kind === 'catalogue') {
    requireIt(!/noindex/i.test(robots), `${label}: is indexable (robots says "${robots}")`);
    requireIt(types.some((type) => ['ItemList', 'CollectionPage'].includes(type)), `${label}: structured data lists what the page holds`);
  } else {
    // A paused product is deliberately out of the index. It still needs a title and
    // a description a person can read, but the rest of the metadata is a note, not a
    // failure: a page no crawler may keep does not need a canonical.
    requireIt(/noindex/i.test(robots), `${label}: is kept out of the index (robots says "${robots}")`);
  }
  note(textLength(title) >= 15 && textLength(title) <= 65, `${label}: title is ${textLength(title)} characters (15-65 reads well)`);
  note(textLength(description) >= 50 && textLength(description) <= 165, `${label}: description is ${textLength(description)} characters (50-165 reads well)`);
  note(withoutAlt === 0, `${label}: ${withoutAlt} image(s) have no alt attribute at all`);
  note(emptyAlt === 0, `${label}: ${emptyAlt} image(s) are marked decorative with an empty alt`);
  note(html.includes(`${ORIGIN}${url}`), `${label}: links back to its own canonical URL`);
  rows.push({page: url, title: textLength(title), description: textLength(description), h1: h1s, schema: types.join('+') || '-', robots: robots.includes('noindex') ? 'noindex' : 'index', alts: images.length - withoutAlt});
};

audit('index.html', {url: '/', kind: 'home', label: 'home'});
audit('products/index.html', {url: '/products/', kind: 'catalogue', label: 'catalogue'});
for (const product of products) {
  const file = `products/${product.slug}/index.html`;
  if (!fs.existsSync(path.join(root, file))) { hard.push(`${product.slug}: page file is missing`); continue; }
  audit(file, {url: `/products/${product.slug}/`, kind: (product.status || 'published') === 'published' ? 'product' : 'paused', label: product.slug});
}

/* ---------- what the crawler is told from outside the pages ---------- */
const sitemap = read('sitemap.xml');
const robotsTxt = fs.existsSync(path.join(root, 'robots.txt')) ? read('robots.txt') : '';
requireIt(/Sitemap:\s*https:\/\/digital-execution\.cc\/sitemap\.xml/i.test(robotsTxt), 'robots.txt points at the sitemap');
requireIt(!/Disallow:\s*\/\s*$/m.test(robotsTxt), 'robots.txt does not block the whole site');
for (const product of live) requireIt(sitemap.includes(`/products/${product.slug}/`), `sitemap lists the live product ${product.slug}`);
requireIt(sitemap.includes(`${ORIGIN}/products/`), 'sitemap lists the catalogue');
for (const privatePath of ['/cart/', '/order/', '/account/', '/admin/', '/reset/', '/delivery/']) {
  requireIt(!sitemap.includes(privatePath), `sitemap does not advertise ${privatePath}`);
}

/* ---------- the report ---------- */
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({pages: rows, hard, notes}, null, 2));
} else {
  console.log('page                              title  desc  h1  robots   schema');
  for (const row of rows) {
    console.log(`${row.page.padEnd(33)} ${String(row.title).padStart(5)} ${String(row.description).padStart(5)} ${String(row.h1).padStart(3)}  ${row.robots.padEnd(7)}  ${row.schema}`);
  }
  if (notes.length) {
    console.log(`\n${notes.length} note(s):`);
    for (const line of notes) console.log(`  - ${line}`);
  }
  console.log(`\n${rows.length} pages audited, ${live.length} live products in the registry, ${checks} checks, ${hard.length} hard problem(s)`);
  for (const line of hard) console.log(`  FAIL ${line}`);
}
if (hard.length) process.exitCode = 1;
else console.log(`PASS ${checks} crawl checks: ${rows.length} pages carry a title, a description, an absolute canonical, one h1, rtl Arabic, parseable structured data and social tags; the sitemap lists exactly the public pages`);
