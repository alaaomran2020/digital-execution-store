import {ADSENSE_SRC, existingScriptIsReviewed, isAdSenseContentPath, nonceValue, reportOnlyPolicy} from './_adsense-review.js';

const ORIGINAL_CSP = "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
const APEX = 'digital-execution.cc';

// Exact origins only in the non-script directive that needed them during the
// offline test with Google's current library. No blanket origin or scheme grants.
export function enforcingEgyptAdsPolicy(nonce) {
  return reportOnlyPolicy(nonce)
    .replace("connect-src 'self' https://cloudflareinsights.com;", "connect-src 'self' https://cloudflareinsights.com https://ep1.adtrafficquality.google;")
    .replace("frame-src 'none';", "frame-src https://googleads.g.doubleclick.net;")
    .replace("object-src 'none'", "frame-ancestors 'none'; object-src 'none'");
}

export function isEgyptAdsCandidate(request) {
  if (request.method !== 'GET' || request.cf?.country !== 'EG') return false;
  const url = new URL(request.url);
  return url.protocol === 'https:' && url.hostname === APEX &&
    url.search === '' && isAdSenseContentPath(url.pathname);
}

function isAutomaticRumScript(element) {
  if (!element.getAttribute('data-cf-beacon') || !element.getAttribute('integrity')) return false;
  try {
    const src = new URL(element.getAttribute('src'));
    return src.origin === 'https://static.cloudflareinsights.com' && src.search === '' && src.hash === '' &&
      /^\/beacon\.min\.js(?:\/v[a-z0-9]+)?$/i.test(src.pathname);
  } catch {
    return false;
  }
}

export async function renderEgyptAdsIfSafe(response, request) {
  // If the upstream response has any different CSP, is not an HTML page, or is
  // uncacheably large, leave it alone instead of accidentally relaxing it.
  if (!isEgyptAdsCandidate(request) || response.status !== 200 || !/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') || '') ||
    response.headers.get('content-security-policy') !== ORIGINAL_CSP || !response.body ||
    Number(response.headers.get('content-length') || 0) > 256_000) return response;

  const nonce = nonceValue();
  const pageURL = new URL(request.url);
  let automaticRum = 0;
  let heads = 0;
  let alreadyTagged = false;
  try {
    const candidate = new HTMLRewriter()
      .on('script[src]', {element(element) {
        if (element.getAttribute('src') === ADSENSE_SRC) alreadyTagged = true;
        if (existingScriptIsReviewed(element, pageURL)) element.setAttribute('nonce', nonce);
        if (isAutomaticRumScript(element)) {
          automaticRum++;
          element.setAttribute('nonce', nonce);
        }
      }})
      .on('head', {element(element) {
        heads++;
        element.append(`<script nonce="${nonce}" async src="${ADSENSE_SRC}" crossorigin="anonymous"></script>`, {html:true});
      }})
      .transform(response.clone());
    const body = await candidate.arrayBuffer();

    // Automatic Cloudflare analytics is an existing contract. If the Worker
    // cannot see the beacon because the edge inserts it later, do not rewrite
    // anything or change CSP. Manual RUM would require separate validation.
    if (automaticRum !== 1 || heads !== 1 || alreadyTagged || body.byteLength > 262_144) return response;
    const headers = new Headers(response.headers);
    headers.set('content-security-policy', enforcingEgyptAdsPolicy(nonce));
    headers.set('cache-control','private, no-store');
    for (const h of ['content-length','content-encoding','etag','last-modified']) headers.delete(h);
    return new Response(body,{status:response.status,statusText:response.statusText,headers});
  } catch {
    return response;
  }
}
