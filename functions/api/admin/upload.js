// PUT /api/admin/upload?ref=DE-…  body = the package bytes
// The smallest honest way to get a product package into the bucket: the seller
// picks the file in the panel, it goes straight to <reference>/package.zip.
import {fail, adminGate, putFile, putProductFile, fileState, json, KV_FILE_LIMIT} from '../_lib.js';

// R2 takes an 80 MB package. KV is the zero-cost store and its value limit is
// 25 MiB, so a deployment without R2 refuses anything larger with a 413 that says
// so, instead of accepting the upload and failing at the KV write.
const MAX_BYTES = 80 * 1024 * 1024;
const limitFor = (env) => (env.FILES ? MAX_BYTES : KV_FILE_LIMIT);
const tooLarge = (env) => fail(env.FILES
  ? 'الملف أكبر من 80 ميجا'
  : 'الملف أكبر من 25 ميجا، وده حد التخزين', 413);

export async function onRequestPut({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  const url = new URL(request.url);
  const reference = url.searchParams.get('ref') || '';
  const slug = url.searchParams.get('slug') || '';
  const length = Number(request.headers.get('content-length') || 0);
  if (length > limitFor(env)) return tooLarge(env);
  if (!request.body) return fail('empty upload');
  const contentType = request.headers.get('content-type') || 'application/zip';
  if (slug) {
    // The product library: one file per product, reused by every order of it.
    const result = await putProductFile(env, slug, request.body, contentType);
    if (result.error) return fail(result.error, result.status || 400);
    return json({slug, key: result.key, ready: result.ready, size: result.size ?? null});
  }
  const result = await putFile(env, reference, request.body, contentType);
  if (result.error) return fail(result.error, result.status || 400);
  return json({reference, ready: result.state.ready, source: result.state.source || null, size: result.state.size ?? null});
}

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  const url = new URL(request.url);
  const reference = url.searchParams.get('ref') || '';
  return json({reference, ...(await fileState(env, reference))});
}
