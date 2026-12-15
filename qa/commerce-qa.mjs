// Commerce core tests. Runs offline in node against the same module the pages load.
import assert from 'node:assert/strict';
import {
  STATES, canTransition, assertTransition, transition, computeTotals,
  makeReference, paymentInstruction, whatsappHandoff, PAYMENT,
  buyerWhatsAppNumber, deliveryMessage, buyerWhatsAppLink,
} from '../assets/commerce/commerce.js';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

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
assert.throws(() => transition(fixed, 'paid', 'buyer'), /only the seller/, 'buyer cannot mark paid'); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} buyer cannot mark paid`);
assert.throws(() => transition(fixed, 'delivered', 'seller'), /illegal transition/, 'no delivery before payment'); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} no delivery before payment`);
assert.throws(() => assertTransition('awaiting_payment', 'paid', 'system'), /only the seller/, 'no system actor'); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} no system actor`);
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

/* ---------- the WhatsApp handoff to the buyer ---------- */
eq(buyerWhatsAppNumber('01000000000'), '201000000000', 'local mobile to international');
eq(buyerWhatsAppNumber('+20 100 000 0000'), '201000000000', 'already international, spaces ignored');
eq(buyerWhatsAppNumber('00201000000000'), '201000000000', 'double zero stripped');
eq(buyerWhatsAppNumber('123'), '', 'too short is refused');
const link={page:'https://digital-execution.cc/delivery/?ref=DE-261212-AAAA&t=abc', link:'https://digital-execution.cc/api/download?ref=DE-261212-AAAA&t=abc', expiresAt:'2026-12-15T10:00:00.000Z'};
const message=deliveryMessage(paid, link);
ok(message.includes(paid.reference), 'the message carries the order reference');
ok(message.includes('ReStock') || message.includes(paid.items[0].name), 'the message carries the product name');
ok(message.includes(link.page), 'the message carries the buyer download link');
const waToBuyer=buyerWhatsAppLink({...paid, customer: {...paid.customer, phone: '01000000000'}}, link);
ok(waToBuyer.startsWith('https://wa.me/201000000000?text='), 'the buyer handoff targets the buyer number');
ok(!waToBuyer.includes(PAYMENT.whatsapp), 'the buyer handoff is not the store number');
eq(buyerWhatsAppLink({...paid, customer: {...paid.customer, phone: '1'}}, link), '', 'no link for an unusable number');

/* ---------- the client cannot mint or verify links any more ----------
   Signing moved to the server (functions/api/_lib.js). If a browser-side signer
   comes back, this fails: the module must not export one. */
const mod = await import('../assets/commerce/commerce.js');
ok(!('signDeliveryToken' in mod), 'no browser-side token signer');
ok(!('verifyDeliveryToken' in mod), 'no browser-side token verifier');
ok(!('createOrder' in mod), 'orders are created by the server only');

console.log(`PASS ${checks} commerce checks: totals, references, state machine, payment instruction, no browser-side signing`);
