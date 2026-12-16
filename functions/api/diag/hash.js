// TEMPORARY measurement route for one question: how much CPU does one PBKDF2-SHA256
// hash cost on this deployment, per iteration count? It exists only on the
// measurement branch and is deleted before the fix is delivered.
// GET /api/diag/hash?n=20000   (needs the seller passphrase, so nobody else can burn CPU)
import {json, fail, sellerGate} from '../_lib.js';

const enc = new TextEncoder();

export async function onRequestGet({request, env}) {
  const gate = sellerGate(request, env);
  if (!gate.ok) return fail(gate.message, gate.status);
  const url = new URL(request.url);
  const n = Math.max(0, Math.min(400000, Number(url.searchParams.get('n') || 0) || 0));
  const password = 'QaPassw0rd!23';
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const started = performance.now();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', salt, iterations: Math.max(1, n), hash: 'SHA-256'}, key, 256);
  const ms = performance.now() - started;
  return json({n, ms: Math.round(ms * 1000) / 1000, bytes: new Uint8Array(bits).length});
}
