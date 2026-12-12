// GET /api/stats?slug=… — the real number of completed downloads for a product.
// It is a count of actual downloads recorded by /api/download, nothing else:
// there is no seeded value, no rounding and no "people bought this" figure.
// When the counter is zero the endpoint still answers zero, and the card shows
// its trust signals instead of a number.
import {json, fail, loadCatalogue, readStat} from './_lib.js';

export async function onRequestGet({request, env}) {
  const url = new URL(request.url);
  const slug = String(url.searchParams.get('slug') || '');
  if (!slug) return fail('missing slug');
  let catalogue;
  try { catalogue = await loadCatalogue(env, request); } catch { return fail('catalogue unavailable', 503); }
  if (!catalogue.has(slug)) return fail('unknown product', 404);
  return json({slug, downloads: await readStat(env, slug)});
}
