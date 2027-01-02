// Two decisions, made in code, in front of every route this manifest routes.
//
// 1. www → apex. Cloudflare Pages does not support host-level rules in
//    _redirects (a rule for https://www.digital-execution.cc/* was tried and had
//    no effect), so the only place the Host header can be read is a Function. A
//    request whose host is www.digital-execution.cc gets a 301 to the same path
//    and query string on digital-execution.cc.
//
// 2. The seller's surface answers on the canonical apex only. The panel and the
//    admin API are protected by two things on the apex: Cloudflare Access in
//    front of them, and the seller passphrase inside the code. On the
//    *.pages.dev hostnames Access is not in the path at all, so before this file
//    existed the only gate there was the passphrase — a page anyone could reach
//    and a login anyone could hammer. A request to /admin or /api/admin whose
//    Host is not the canonical apex is now answered with a bare 404: the same
//    answer a stranger gets for any path that does not exist, which says nothing
//    about what is behind it.
//
// The one exception is a preview deployment. A preview is a different hostname
// (the branch alias or the deployment hash), it carries no buyer traffic, and it
// binds its own KV namespace, so it is the surface the QA journey runs on. The
// production deployment reports CF_PAGES_BRANCH = 'production' and is therefore
// refused on every host except the apex. To make the rule absolute, delete the
// `isPreviewDeployment` clause below; nothing else depends on it.
//
// Apart from the isolated AdSense review and Egypt-only gate, other requests
// pass through without an external fetch or KV read.
import {adSenseReviewResponse, isAdSenseReviewRequest} from './_adsense-review.js';
import {isEgyptAdsCandidate, renderEgyptAdsIfSafe} from './_adsense-eg-candidate.js';

const WWW_HOST = 'www.digital-execution.cc';
const CANONICAL_HOST = 'digital-execution.cc';
const CANONICAL_ORIGIN = `https://${CANONICAL_HOST}`;

// /admin, /admin/…, /api/admin, /api/admin/…
const ADMIN_PATH = /^\/(?:admin(?:\/|$)|api\/admin(?:\/|$))/;

const isPreviewDeployment = (env) => {
  const branch = String(env?.CF_PAGES_BRANCH || '');
  return branch !== '' && branch !== 'production';
};

const notFound = () => new Response('Not Found', {
  status: 404,
  headers: {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    'x-robots-tag': 'noindex',
  },
});

export async function onRequest(context) {
  const url = new URL(context.request.url);
  // pathname always starts with "/", so the two pieces cannot produce "//" or
  // drop the slash before the query string.
  if (url.hostname === WWW_HOST) {
    return new Response(null, {
      status: 301,
      headers: {location: CANONICAL_ORIGIN + url.pathname + url.search},
    });
  }
  if (ADMIN_PATH.test(url.pathname) && url.hostname !== CANONICAL_HOST && !isPreviewDeployment(context.env)) {
    return notFound();
  }
  if (isEgyptAdsCandidate(context.request)) return renderEgyptAdsIfSafe(await context.next(), context.request);
  if (!isAdSenseReviewRequest(context.request, context.env)) return context.next();
  return adSenseReviewResponse(await context.next(), context.request);
}
