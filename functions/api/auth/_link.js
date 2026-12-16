/* Orders and accounts meet here.
 *
 * An order is created with whatever the buyer typed at checkout, including an
 * optional email. When an account with that email exists, the order is attached
 * to it, so «طلباتي» shows it without the buyer having to keep the link.
 */
import {accountOrdersKey, normaliseEmail} from '../_auth.js';
import {listOrderRows} from '../_lib.js';

export async function linkOrderToAccount(env, order) {
  const email = normaliseEmail(order?.customer?.email);
  if (!email || !env.ORDERS) return false;
  const user = await env.ORDERS.get(`user:${email}`);
  if (!user) return false;
  const key = accountOrdersKey(email);
  const refs = JSON.parse((await env.ORDERS.get(key)) || '[]');
  if (!refs.includes(order.reference)) {
    refs.push(order.reference);
    await env.ORDERS.put(key, JSON.stringify(refs.slice(-200)));
  }
  return true;
}

/* Called at login: an account made after the order still gets to see it.
   This scan runs once per account — a marker key records that it happened — and it
   reads the compact rows each order keeps in its key metadata, so it costs key pages
   rather than one read per order. Every order placed after that is linked when it is
   created (linkOrderToAccount), so a returning customer's login reads two small keys
   and nothing else. */
export async function linkOrdersToAccount(env, user) {
  if (!env.ORDERS || !user?.email) return 0;
  const email = normaliseEmail(user.email);
  const key = accountOrdersKey(user.email);
  const markerKey = `acctscan:${email}`;
  const linked = JSON.parse((await env.ORDERS.get(key)) || '[]');
  if (await env.ORDERS.get(markerKey)) return 0;
  if (Array.isArray(linked) && linked.length) return 0;
  const {rows} = await listOrderRows(env);
  const refs = new Set(linked);
  let added = 0;
  for (const row of rows) {
    if (normaliseEmail(row.e) === email && !refs.has(row.r)) {
      refs.add(row.r);
      added += 1;
    }
  }
  await env.ORDERS.put(key, JSON.stringify([...refs].slice(-200)));
  /* The marker is what makes this a one-time scan, so it must not outlive a scan
     that found nothing. KV is eventually consistent between locations: an order
     written a second earlier in another colo can be absent from the key list this
     scan reads, and a year-long marker would then hide that order from the buyer
     for ever. A short marker lets the next sign-in try again; a scan that did find
     orders keeps the account quiet for a year. */
  await env.ORDERS.put(markerKey, new Date().toISOString(), {expirationTtl: added ? 60 * 60 * 24 * 365 : 60 * 15});
  return added;
}
