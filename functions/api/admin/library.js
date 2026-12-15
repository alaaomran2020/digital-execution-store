// GET /api/admin/library — every published product and whether its file is in the
// bucket. One upload per product serves every order of that product.
import {json, fail, adminGate, loadCatalogue, libraryState} from '../_lib.js';

export async function onRequestGet({request, env}) {
  const gate = await adminGate(env, request);
  if (!gate.ok) return fail(gate.message, gate.status);
  let catalogue;
  try { catalogue = await loadCatalogue(env, request); } catch { return fail('catalogue unavailable', 503); }
  const products = await libraryState(env, catalogue);
  return json({count: products.length, ready: products.filter((p) => p.ready).length, products});
}
