// The product page's way into the cart.
//
// Two rules, and both are asserted here rather than trusted:
//   1. A paid product links to /cart/?add=<slug> only when the commerce backend
//      is switched on. With the backend off the page is exactly what the live
//      site serves today: one WhatsApp action and nothing that leads to a page
//      the host cannot answer.
//   2. A free product never enters the cart. It has its own route, so a buyer is
//      never asked to check out something that costs nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {renderStorefront, buyActions} from './storefront-build.mjs';

const publishedSlugs = JSON.parse(fs.readFileSync('data/products.json', 'utf8'))
  .filter((product) => product.status === 'published')
  .map((product) => product.slug);

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const pagesFor = (options, slugs = publishedSlugs) => {
  const files = renderStorefront(options);
  const wanted = new Set(slugs.map((slug) => `products/${slug}/index.html`));
  return new Map([...files.entries()].filter(([file]) => wanted.has(file)));
};

/* ---------- backend off: the entry ships hidden, and the host decides ----------
   The page carries the cart entry so a host that does have a backend can reveal it,
   but it is hidden and /assets/commerce/entry.js only unhides it after the host
   answers that /api/orders exists. On the static host the buyer sees what the site
   shows today: the WhatsApp action, and nothing that leads to a checkout that is not
   deployed. */
const off = pagesFor({commerce: false});
/* The number comes from the registry: the catalog is whatever the owner has
   published today, and a paused product has no commerce page to check. */
const publishedNow = JSON.parse(fs.readFileSync('data/products.json', 'utf8')).filter((row) => row.status === 'published');
ok(off.size === publishedNow.length && off.size > 0, `every published product page is rendered (${off.size} of ${publishedNow.length})`);
for (const [file, html] of off) {
  const slug = file.split('/')[1];
  ok(html.includes(`href="/cart/?add=${slug}"`), `${file}: the entry names that product`);
  ok(/data-commerce-entry hidden/.test(html), `${file}: and ships hidden until the host answers`);
  ok(html.includes('/assets/commerce/entry.js'), `${file}: with the host probe that reveals it`);
  ok(html.includes('id="orderWhatsApp"'), `${file}: the WhatsApp action is still there`);
  ok(!html.includes('pf-free"'), `${file}: no free route on a paid product`);
}

/* ---------- backend on: one cart entry per paid product, next to the buy button ---------- */
const on = pagesFor({commerce: true});
for (const [file, html] of on) {
  const slug = file.split('/')[1];
  const links = [...html.matchAll(/href="\/cart\/\?add=([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));
  eq(links.length, 1, `${file}: exactly one cart entry`);
  eq(links[0], slug, `${file}: the cart entry carries that product's slug`);
  const hero = html.slice(html.indexOf('pf-hero-actions'), html.indexOf('</div>', html.indexOf('pf-hero-actions')));
  ok(hero.includes('/cart/?add='), `${file}: the cart entry sits in the hero action row`);
  ok(hero.includes('id="orderWhatsApp"'), `${file}: beside the WhatsApp action, not instead of it`);
  ok(/class="ds-btn ds-btn--ghost pf-cart"/.test(hero), `${file}: the cart entry is the secondary button`);
  ok(!/data-commerce-entry/.test(hero), `${file}: and is visible when the build knows the backend is on`);
}

/* ---------- a free product takes its own route, never the cart ---------- */
const paid = {slug: 'freelancer-business-os', price: 299};
const free = {slug: 'free-sample-kit', price: 0, access_url: '/tools/sample-kit/'};
const freeNoUrl = {slug: 'free-sample-kit', price: 0};

let actions = buyActions(paid, {commerce: true});
eq(actions.cartHref, '/cart/?add=freelancer-business-os', 'a paid product gets a cart link when the backend is on');
eq(actions.freeHref, null, 'a paid product gets no free route');

actions = buyActions(paid, {commerce: false});
eq(actions.cartHref, '/cart/?add=freelancer-business-os', 'a paid product still names its cart entry while the build knows no backend is deployed');
eq(actions.cartNeedsBackend, true, 'and marks it to ship hidden until the host answers');

actions = buyActions(free, {commerce: true});
eq(actions.cartHref, null, 'a free product never gets a cart link, backend on');
eq(actions.freeHref, '/tools/sample-kit/', 'a free product uses its own route');
eq(actions.isFree, true, 'a zero price is a free product');

actions = buyActions(freeNoUrl, {commerce: true});
eq(actions.freeHref, '/tools/', 'a free product without its own url falls back to the free tools');
eq(actions.cartHref, null, 'and still never enters the cart');

console.log(`PASS ${checks} commerce entry checks: no cart while the backend is off, one cart entry per paid product beside the WhatsApp action when it is on, free products routed away from the cart`);
