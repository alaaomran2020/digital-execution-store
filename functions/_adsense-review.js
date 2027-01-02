// This is a review surface, not an advertising switch. The production host and
// other deployment branches never enter it. Google stays inside an HTML template
// (inert in a browser); the enforcing CSP remains unchanged on the review host.
const REVIEW_BRANCH = 'fix/adsense-nonce-review-20261217';
const REVIEW_HOST = 'fix-adsense-nonce-review-20261217.digital-execution-store.pages.dev';
const PREVIEW_HASH_HOST = /^[0-9a-f]{8}\.digital-execution-store\.pages\.dev$/;
export const ADSENSE_SRC = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5525702895427219';

// Only selected, substantive public pages. A new or reactivated product requires
// an explicit review; checkout, order, redirects, admin, and errors stay out.
const REVIEW_PATHS = new Set([
  '/', '/about/', '/updates/',
  '/products/restock-desk/',
  '/products/lawyer-professional-toolkit/',
  '/products/agricultural-engineer-toolkit/',
  '/products/teacher-professional-toolkit/',
  '/products/freelancer-business-os/',
  '/products/social-seller-ecommerce-os/',
  '/products/clinic-medical-center-os/',
  '/products/graphic-designer-business-os/',
  '/products/professional-services-office-os/',
  '/products/business-os-unified/',
  '/products/accountant-professional-toolkit/',
  '/products/civil-engineer-toolkit/',
]);

// Apply the nonce only to executable, reviewed first-party script paths already
// used by these pages. Do not bless arbitrary script tags or inline handlers.
const REVIEWED_SCRIPT_PATHS = new Set(['/script.js', '/header.js', '/footer.js', '/landing-experience.js']);

export function nonceValue() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes));
}

export function reportOnlyPolicy(nonce) {
  // frame-ancestors is not applicable to a Report-Only policy; the original
  // enforced CSP still provides frame-ancestors 'none'. No external reports.
  return `default-src 'none'; script-src 'nonce-${nonce}' 'strict-dynamic'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; frame-src 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`;
}

export function isAdSenseContentPath(pathname) { return REVIEW_PATHS.has(pathname); }

export function isAdSenseReviewRequest(request, env) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.protocol !== 'https:' || url.search || !REVIEW_PATHS.has(url.pathname)) return false;
  // Pages supplies the branch in the build environment; when it is unavailable
  // to the Function, the exact preview alias still works, never the apex.
  return url.hostname === REVIEW_HOST ||
    (env?.CF_PAGES_BRANCH === REVIEW_BRANCH && PREVIEW_HASH_HOST.test(url.hostname));
}

export function existingScriptIsReviewed(element, pageURL) {
  try {
    const source = new URL(element.getAttribute('src'), pageURL);
    return source.origin === pageURL.origin && REVIEWED_SCRIPT_PATHS.has(source.pathname) &&
      (source.search === '' || /^\?v=[a-z\d_-]+$/i.test(source.search)) && source.hash === '';
  } catch {
    return false;
  }
}

export function adSenseReviewResponse(response, request) {
  if (response.status !== 200 || !/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) return response;
  if (response.headers.has('content-security-policy-report-only')) return response;
  const nonce = nonceValue();
  const pageURL = new URL(request.url);
  const headers = new Headers(response.headers);
  headers.set('content-security-policy-report-only', reportOnlyPolicy(nonce));
  headers.set('cache-control', 'private, no-store');
  headers.set('x-robots-tag', 'noindex');
  for (const name of ['content-length', 'etag', 'last-modified']) headers.delete(name);

  const reviewMarkup = `<template id="adsense-review-only"><script nonce="${nonce}" async src="${ADSENSE_SRC}" crossorigin="anonymous"></script></template>`;
  // Cloudflare's HTMLRewriter keeps existing markup/SEO intact. Inject once in
  // head, do not add a visible ad slot, and never promote the inert template.
  return new HTMLRewriter()
    .on('script[src]', {element(element) {
      if (existingScriptIsReviewed(element, pageURL)) element.setAttribute('nonce', nonce);
    }})
    .on('head', {element(element) { element.append(reviewMarkup, {html: true}); }})
    .transform(new Response(response.body, {status: response.status, headers}));
}
