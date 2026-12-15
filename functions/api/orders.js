// POST /api/orders   create an order (prices come from the registry, never the client)
// GET  /api/orders?ref=…&token=…   the buyer reads their own order, plus their
//                                  download once the seller has confirmed payment
import {json, fail, loadCatalogue, validateCart, validateCustomer, createOrder, orderForBuyer, deliveryView, orderFingerprint, orderGate, noteOrder, sha256} from './_lib.js';
import {linkOrderToAccount} from './auth/_link.js';
import {sameOrigin, requireJson} from './_auth.js';

export async function onRequestPost({request, env}) {
  // An order is a write: it costs KV writes and puts a stranger's name in the panel.
  // JSON-only means a cross-site page cannot send one without a preflight this route
  // never answers, and the origin check refuses it even if a browser skips that.
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  if (!requireJson(request)) return fail('expected application/json', 415);
  let body;
  try { body = await request.json(); } catch { return fail('invalid json'); }
  let catalogue;
  try { catalogue = await loadCatalogue(env, request); } catch { return fail('catalogue unavailable', 503); }
  const cart = validateCart(body?.items, catalogue);
  if (cart.error) return fail(cart.error);
  // a product the seller switched off from the panel cannot be ordered, even
  // though the static page still shows it until the next build
  for (const item of cart.items) {
    if (await env.ORDERS.get(`productoff:${item.slug}`)) {
      return fail('المنتج ده مش متاح للطلب دلوقتي. كلّم المتجر على واتساب.', 409);
    }
  }
  const who = validateCustomer(body?.customer);
  if (who.error) return fail(who.error);
  /* Before anything is written: is this caller allowed another order, and is this
     the same order it just sent? The answer costs one read and, for a refusal, no
     write at all. */
  const fingerprint = await orderFingerprint(cart.items, who.customer);
  // the phone is hashed before it reaches the counter record: the record says
  // "this number ordered three times", never which number
  const phoneHash = await sha256(String(who.customer.phone || ''));
  const door = await orderGate(env, request, fingerprint, phoneHash);
  if (!door.ok) return fail(door.message, door.status);
  if (door.duplicate) {
    // the same cart from the same person a moment ago: answer with the first order
    const existing = await orderForBuyer(env, door.duplicate.reference, door.duplicate.buyerToken);
    return json({
      reference: door.duplicate.reference,
      buyerToken: door.duplicate.buyerToken,
      duplicate: true,
      state: existing?.state || 'awaiting_payment',
      totals: existing?.totals || null,
      createdAt: existing?.createdAt || null,
    }, 200);
  }
  const {order, buyerToken} = await createOrder(env, {items: cart.items, customer: who.customer});
  // if an account already uses that email, the order shows up in «طلباتي»
  await linkOrderToAccount(env, order);
  await noteOrder(env, door.record, door.client, fingerprint, {reference: order.reference, buyerToken}, door.phone);
  return json({reference: order.reference, state: order.state, totals: order.totals, buyerToken, createdAt: order.createdAt}, 201);
}

export async function onRequestGet({request, env}) {
  const url = new URL(request.url);
  const reference = url.searchParams.get('ref') || '';
  const token = url.searchParams.get('token') || '';
  const order = await orderForBuyer(env, reference, token);
  if (!order) return fail('not found', 404);
  const {customer, ...rest} = order;
  // A download exists only after the seller confirmed payment: an unpaid order
  // never carries a link, not even a dead one.
  const download = await deliveryView(env, order, url.origin);
  return json({
    ...rest,
    download,
    customer: {
      name: customer.name,
      phone: customer.phone.slice(-4).padStart(customer.phone.length, '*'),
      email: customer.email ? customer.email.replace(/^(.).*@/, '$1***@') : '',
    },
  }, 200, {'cache-control': 'no-store, max-age=0'});
}

export async function onRequestOptions() { return new Response(null, {status: 204}); }
