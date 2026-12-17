import assert from 'node:assert/strict';
import fs from 'node:fs';
import {onRequest} from '../functions/_middleware.js';
import {ADSENSE_SRC, isAdSenseReviewRequest, reportOnlyPolicy} from '../functions/_adsense-review.js';
import {isEgyptAdsCandidate, enforcingEgyptAdsPolicy, renderEgyptAdsIfSafe} from '../functions/_adsense-eg-candidate.js';

const alias = 'fix-adsense-nonce-review-20261217.digital-execution-store.pages.dev';
const branch = 'fix/adsense-nonce-review-20261217';
const base = 'https://' + alias;
const apex = 'https://digital-execution.cc';
const baseline = fs.readFileSync('_headers', 'utf8').match(/^\s*Content-Security-Policy: ([^\r\n]+)$/m)[1];
const html = '<!doctype html><head><script src="/header.js?v=v1"></script><script src="/unknown.js"></script><script src="https://outside.invalid/header.js"></script><script src="/header.js?v=x&open=y"></script><script>nothing()</script><script type="application/ld+json">{}</script></head><body>text only</body>';
let checks = 0;
function eq(got, want, reason) { assert.deepEqual(got, want, reason); checks++; }
function ok(got, reason) { assert.ok(got, reason); checks++; }
function page(body = html, status = 200, extra = {}) {
  return new Response(body, {status, headers: {
    'content-type': 'text/html; charset=utf-8', 'content-security-policy': baseline,
    'cache-control': 'public, max-age=0', 'content-length': '77', 'etag': 'abc',
    'last-modified': 'Sat, 12 Dec 2026 16:00:00 GMT', ...extra,
  }});
}
async function serve(url, env = {}, response = page(), method = 'GET') {
  return onRequest({request: new Request(url, {method}), env, next: async () => response});
}

// Minimal test double for the two HTMLRewriter callbacks. The real Pages
// preview is additionally checked for rewritten markup, headers, and behavior.
globalThis.HTMLRewriter = class {
  constructor() { this.handlers = new Map(); }
  on(selector, handlers) { this.handlers.set(selector, handlers); return this; }
  transform(response) {
    const handlers = this.handlers;
    const body = new ReadableStream({async start(controller) {
      let markup = await response.text();
      markup = markup.replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi, (tag, url) => {
        let out = tag;
        handlers.get('script[src]').element({
          getAttribute: name => name === 'src' ? url : null,
          setAttribute: (name, value) => {out = tag.slice(0, -1) + ` ${name}="${value}">`;},
        });
        return out;
      });
      markup = markup.replace('</head>', () => {
        let append = '';
        handlers.get('head').element({append(text, options) {assert.equal(options.html, true); append = text;}});
        return append + '</head>';
      });
      controller.enqueue(new TextEncoder().encode(markup)); controller.close();
    }});
    return new Response(body, {status: response.status, headers: response.headers});
  }
};

const registry = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));
const published = registry.filter(x => x.status === 'published');
const publicPaths = ['/', '/about/', '/updates/', ...published.map(x => '/'+x.product_url)];
for (const path of publicPaths) {
  ok(isAdSenseReviewRequest(new Request(base + path), {}), `${path}: identified on the exact preview alias`);
  ok(!isAdSenseReviewRequest(new Request(apex + path), {CF_PAGES_BRANCH: branch}), `${path}: never on the apex`);
}
for (const p of registry.filter(x => x.status !== 'published')) {
  ok(!isAdSenseReviewRequest(new Request(base + '/products/' + p.slug + '/'), {}), `${p.slug} is not under review`);
}
for (const [path, note] of [
  ['/products/', 'catalog'], ['/privacy', 'privacy'], ['/terms', 'terms'], ['/refund/', 'refund'], ['/contact/', 'contact'],
  ['/cart/', 'cart'], ['/order/', 'order'], ['/delivery/', 'delivery'], ['/account/', 'account'], ['/reset/', 'reset'],
  ['/after-purchase/business/', 'buyer-only information'], ['/admin/', 'admin'], ['/api/orders', 'API'], ['/404.html', 'error'],
  ['/missing/', 'unknown'], ['/assets/commerce/commerce.js', 'asset'], ['/?q=sample', 'query string'], ['/tools/', 'tools'], ['/guides/', 'guides'],
]) {
  const old = page();
  const env = path === '/admin/' ? {CF_PAGES_BRANCH: branch} : {};
  eq(await serve(base + path, env, old), old, `${note} is passed through unchanged`);
}
const blockedAdmin = await serve(base + '/admin/');
eq(blockedAdmin.status, 404, 'no runtime branch hint keeps the old closed admin gate');
eq(blockedAdmin.headers.get('content-security-policy-report-only'), null, 'no candidate policy on the admin gate');
for (const host of ['digital-execution.cc', 'digital-execution-store.pages.dev', 'different-branch.digital-execution-store.pages.dev', alias+'.invalid']) {
  const old=page(); eq(await serve('https://'+host+'/', {CF_PAGES_BRANCH: branch}, old), old, `${host} not eligible`);
}
const hash = 'https://1234abcd.digital-execution-store.pages.dev/';
for (const e of [{}, {CF_PAGES_BRANCH: 'production'}, {CF_PAGES_BRANCH: 'anything-else'}]) {
  const old=page(); eq(await serve(hash, e, old), old, 'hash preview needs the exact branch in the runtime environment');
}
ok((await serve(hash, {CF_PAGES_BRANCH: branch})).headers.has('content-security-policy-report-only'), 'matched hash preview');
for (const [response, method] of [
  [page(null), 'HEAD'], [page(null, 304), 'GET'], [page('redirect', 302), 'GET'],
  [page('missing', 404), 'GET'], [page('failure', 500), 'GET'],
  [page('{}', 200, {'content-type':'application/json'}), 'GET'],
  [page(html, 200, {'content-security-policy-report-only':'default-src \'self\''}), 'GET'],
]) eq(await serve(base+'/', {}, response, method), response, 'leave non-page or already configured responses untouched');

const one = await serve(base+'/');
const two = await serve(base+'/');
const report = one.headers.get('content-security-policy-report-only');
const nonce = report.match(/'nonce-([a-z\d+/]{32})'/i)?.[1];
ok(nonce, 'the header carries a 192-bit base64 nonce');
eq(report, reportOnlyPolicy(nonce), 'the header matches the full intended candidate');
ok(report !== two.headers.get('content-security-policy-report-only'), 'nonce changes per 200 response');
eq(one.headers.get('content-security-policy'), baseline, 'existing enforcing policy is untouched');
eq(one.headers.get('cache-control'), 'private, no-store', 'nonce output is not cached');
eq(one.headers.get('x-robots-tag'), 'noindex', 'preview is not indexable');
for (const h of ['etag', 'last-modified', 'content-length']) eq(one.headers.get(h), null, `${h} removed after rewriting`);
const scriptDirective = report.split(';').find(x=>x.trim().startsWith('script-src '));
ok(scriptDirective.includes("'strict-dynamic'") && !/unsafe|https?:|\*/.test(scriptDirective), 'no unsafe script flags or expansion to any origin');
ok(report.includes("frame-src 'none'"), 'ad frames are not enabled');
const output = await one.text();
const proof = `<template id="adsense-review-only"><script nonce="${nonce}" async src="${ADSENSE_SRC}" crossorigin="anonymous"></script></template>`;
ok(output.includes(proof) && output.split(ADSENSE_SRC).length === 2, 'exact Google snippet only inside one inert template');
const rest = output.replace(proof, '');
ok(rest.includes(`<script src="/header.js?v=v1" nonce="${nonce}">`), 'the existing reviewed script carries the same nonce');
eq(rest.split(`nonce="${nonce}"`).length, 2, 'unknown URLs, unexpected query and inline scripts get no nonce');
ok(rest.includes('<script type="application/ld+json">{}</script>'), 'structured data is unchanged');
console.log(`PASS ${checks} isolated AdSense preview checks; ${publicPaths.length} eligible public routes`);

const geoRequest=(path,country,init={})=>Object.assign(new Request(apex+path,init), {cf:country===null?undefined:{country}});
for(const path of publicPaths){
  ok(isEgyptAdsCandidate(geoRequest(path,'EG')),`${path}: EG reaches the production candidate`);
  for(const country of ['DE','FR','GB','CH','US','XX',null]) ok(!isEgyptAdsCandidate(geoRequest(path,country,{headers:{'CF-IPCountry':'EG'}})),`${path}: non-EG or missing stays out, request header cannot override`);
}
for(const path of ['/products/','/cart/','/order/','/account/','/delivery/','/admin/','/404.html','/products/career-kit/','/guides/','/?token=x']) ok(!isEgyptAdsCandidate(geoRequest(path,'EG')),`${path}: never activate`);
ok(!isEgyptAdsCandidate(geoRequest('/','EG',{method:'HEAD'})),'non-GET stays out');
const actual=enforcingEgyptAdsPolicy('a'.repeat(32));
const directive=(name)=>actual.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+' '));
eq(directive('frame-src'),'frame-src https://googleads.g.doubleclick.net','one proven frame host');
eq(directive('connect-src'),"connect-src 'self' https://cloudflareinsights.com https://ep1.adtrafficquality.google",'one additional proven connection host');
eq(directive('img-src'),"img-src 'self' data:",'no additional image hosts without evidence');
eq(directive('script-src'),`script-src 'nonce-${'a'.repeat(32)}' 'strict-dynamic'`,'script sources remain nonce only');
eq(directive('frame-ancestors'),"frame-ancestors 'none'",'real CSP keeps framing protection');
const noRum=page(); eq(await renderEgyptAdsIfSafe(noRum,geoRequest('/','EG')),noRum,'no verified beacon: retain the old page and CSP');
console.log(`PASS ${checks} total AdSense preview and geographic-scope assertions`);
