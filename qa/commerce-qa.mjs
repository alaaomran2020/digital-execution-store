// Commerce core tests. Runs offline in node against the same module the pages load.
import assert from 'node:assert/strict';
import {
  STATES, canTransition, assertTransition, transition, computeTotals, createOrder,
  makeReference, paymentInstruction, whatsappHandoff, signDeliveryToken, verifyDeliveryToken,
  PAYMENT,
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
const fixed = createOrder({items: [{slug: 'a', name: 'A', price: 699, qty: 1}], customer: {name: 'تست', phone: '01000000000'}, now: new Date('2026-12-12T10:00:00Z'), random: () => 0});
eq(fixed.reference, 'DE-261212-AAAA', 'deterministic reference');
eq(fixed.state, 'awaiting_payment', 'new order waits for payment');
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

/* ---------- delivery tokens ---------- */
const key = 'test-passphrase';
const expiresAt = new Date('2026-12-13T00:00:00Z').toISOString();
const token = await signDeliveryToken({orderRef: paid.reference, expiresAt, nonce: 'n-1'}, key);
const now = new Date('2026-12-12T12:00:00Z');
eq((await verifyDeliveryToken(token, key, {orderRef: paid.reference, now})).ok, true, 'valid token accepted');
eq((await verifyDeliveryToken(token, key, {orderRef: 'DE-261212-ZZZZ', now})).reason, 'wrong-order', 'wrong order refused');
eq((await verifyDeliveryToken(token, key, {orderRef: paid.reference, revoked: true, now})).reason, 'revoked', 'revoked token refused');
eq((await verifyDeliveryToken(token, key, {orderRef: paid.reference, now: new Date('2026-12-14T00:00:00Z')})).reason, 'expired', 'expired token refused');
eq((await verifyDeliveryToken(token, 'other-passphrase', {orderRef: paid.reference, now})).reason, 'bad-signature', 'foreign key refused');
const tamperedPayload = `${token.split('.')[0].slice(0, -2)}AA.${token.split('.')[1]}`;
const tampered = await verifyDeliveryToken(tamperedPayload, key, {orderRef: paid.reference, now});
ok(!tampered.ok && ['bad-signature', 'malformed'].includes(tampered.reason), 'tampered payload refused');
eq((await verifyDeliveryToken('not-a-token', key, {})).reason, 'malformed', 'malformed token refused');
eq((await verifyDeliveryToken(`${token}A`, key, {orderRef: paid.reference, now})).reason, 'bad-signature', 'appended signature refused');

console.log(`PASS ${checks} commerce checks: totals, references, state machine, payment instruction, delivery tokens`);
