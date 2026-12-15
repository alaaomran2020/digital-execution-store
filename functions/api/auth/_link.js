/* Orders and accounts meet here.
 *
 * An order is created with whatever the buyer typed at checkout, including an
 * optional email. When an account with that email exists, the order is attached
 * to it, so «طلباتي» shows it without the buyer having to keep the link.
 */
import {accountOrdersKey, normaliseEmail} from '../_auth.js';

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
   The scan is the expensive part — one read per order in the store — so it only
   runs for an account that has never been linked. Every order placed after that is
   linked when it is created (linkOrderToAccount), so a returning customer's login
   costs one read, not one per order. */
export async function linkOrdersToAccount(env, user) {
  if (!env.ORDERS || !user?.email) return 0;
  const key = accountOrdersKey(user.email);
  const linked = JSON.parse((await env.ORDERS.get(key)) || '[]');
  if (Array.isArray(linked) && linked.length) return 0;
  const refs = new Set(linked);
  let added = 0;
  const list = await env.ORDERS.list({prefix: 'order:'});
  for (const {name} of list.keys.slice(0, 1000)) {
    const raw = await env.ORDERS.get(name);
    if (!raw) continue;
    const order = JSON.parse(raw);
    if (normaliseEmail(order?.customer?.email) === normaliseEmail(user.email) && !refs.has(order.reference)) {
      refs.add(order.reference);
      added += 1;
    }
  }
  await env.ORDERS.put(key, JSON.stringify([...refs].slice(-200)));
  return added;
}
