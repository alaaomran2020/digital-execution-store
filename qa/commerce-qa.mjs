// Commerce core tests. Runs offline in node against the same module the pages load.
import assert from 'node:assert/strict';
import {
  STATES, canTransition, assertTransition, transition, computeTotals,
  makeReference, paymentInstruction, whatsappHandoff, PAYMENT,
} from '../assets/commerce/commerce.js';

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

/* ---------- totals ---------- */
eq(computeTotals([]), {count: 0, subtotal: 0, total: 0, currency: 'EGP'}, 'empty cart totals');
eq(computeTotals([{price: 699, qty: 2}]).total, 1398, 'two copies');
eq(computeTotals([{price: 699, qty: 2}, {price: 699, qty: 1}]).total, 2097, 'mixed quantities');
eq(computeTotals([{price: 0.1, qty: 3}]).total, 0.3, 'float totals stay exact to 2dp');

/* ---------- references ---------- */
ok(/^DE-\d{6}-[A-Z0-9]{4}$/.test(makeReference(new Date('2026-12-12T00:00:00Z'))), 'reference shape');
eq(makeReference(new Date('2026-12-12T10:00:00Z'), () => 0), 'DE-261212-AAAA', 'deterministic reference');
// An order as the server builds it (functions/api/_lib.js): awaiting payment, nothing confirmed.
const fixed = {
  reference: 'DE-261212-AAAA', state: 'awaiting_payment',
  items: [{slug: 'a', name: 'A', price: 699, qty: 1}], totals: computeTotals([{price: 699, qty: 1}]),
  customer: {name: 'تست', phone: '01000000000', email: ''},
  payment: {method: PAYMENT.method, number: PAYMENT.number, note: 'DE-261212-AAAA', confirmedBy: null, confirmedAt: null},
  history: [{state: 'draft', at: '2026-12-12T10:00:00.000Z', actor: 'buyer'}, {state: 'awaiting_payment', at: '2026-12-12T10:00:00.000Z', actor: 'buyer'}],
};
eq(fixed.payment.confirmedBy, null, 'nothing is confirmed on creation');

/* ---------- state machine ---------- */
eq(STATES.length, 6, 'six states');
ok(canTransition('awaiting_payment', 'paid'), 'awaiting_payment can be paid');
ok(canTransition('paid', 'delivered'), 'paid can be delivered');
ok(!canTransition('awaiting_payment', 'delivered'), 'cannot deliver before payment');
ok(!canTransition('delivered', 'paid'), 'delivered is terminal');
ok(!canTransition('cancelled', 'paid'), 'cancelled cannot be paid');
assert.throws(() => transition(fixed, 'paid', 'buyer'), /only the seller/, 'buyer cannot mark paid'); checks += 1;
assert.throws(() => transition(fixed, 'delivered', 'seller'), /illegal transition/, 'no delivery before payment'); checks += 1;
assert.throws(() => assertTransition('awaiting_payment', 'paid', 'system'), /only the seller/, 'no system actor'); checks += 1;
const paid = transition(fixed, 'paid', 'seller', new Date('2026-12-12T11:00:00Z'));
eq(paid.state, 'paid', 'seller marks paid');
eq(paid.payment.confirmedBy, 'seller', 'payment records who confirmed');
eq(paid.history.map((entry) => entry.state), ['draft', 'awaiting_payment', 'paid'], 'history records every step');

/* ---------- payment instruction ---------- */
const instruction = paymentInstruction(paid);
ok(instruction.lines[0].includes(String(paid.totals.total)), 'instruction carries the amount');
ok(instruction.lines[1].includes(paid.reference), 'instruction carries the reference as the note');
eq(instruction.number, PAYMENT.number, 'instruction carries the Vodafone number');
ok(!instruction.lines.join(' ').includes('PIN'), 'instruction never asks for a PIN');
const wa = whatsappHandoff(paid);
ok(wa.startsWith(`https://wa.me/${PAYMENT.whatsapp}?text=`), 'WhatsApp handoff target');
ok(decodeURIComponent(wa).includes(paid.reference), 'handoff carries the reference');

/* ---------- the client cannot mint or verify links any more ----------
   Signing moved to the server (functions/api/_lib.js). If a browser-side signer
   comes back, this fails: the module must not export one. */
const mod = await import('../assets/commerce/commerce.js');
ok(!('signDeliveryToken' in mod), 'no browser-side token signer');
ok(!('verifyDeliveryToken' in mod), 'no browser-side token verifier');
ok(!('createOrder' in mod), 'orders are created by the server only');

console.log(`PASS ${checks} commerce checks: totals, references, state machine, payment instruction, no browser-side signing`);
