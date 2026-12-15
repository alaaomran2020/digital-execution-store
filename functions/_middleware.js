// www → apex, decided in code.
//
// Why this file exists: Cloudflare Pages does not support host-level rules in
// _redirects (a rule for https://www.digital-execution.cc/* was tried and had no
// effect), so the only place the Host header can be read is a Function. This
// middleware runs in front of the page routes (see _routes.json) and does one
// thing: a request whose host is www.digital-execution.cc gets a 301 to the same
// path and query string on digital-execution.cc.
//
// It stays out of the way of everything else:
//  - the apex is never redirected, so there is no loop;
//  - it returns context.next() untouched for every other host, so /api/* keeps
//    hitting functions/api/_middleware.js and the handlers exactly as before,
//    and static assets keep their own headers from _headers;
//  - it does no fetch, no KV read and no string parsing beyond the URL, so the
//    cost of a pass-through request is one URL parse.

const WWW_HOST = 'www.digital-execution.cc';
const CANONICAL_ORIGIN = 'https://digital-execution.cc';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname !== WWW_HOST) return context.next();
  // pathname always starts with "/", so the two pieces cannot produce "//" or
  // drop the slash before the query string.
  return new Response(null, {
    status: 301,
    headers: {location: CANONICAL_ORIGIN + url.pathname + url.search},
  });
}
