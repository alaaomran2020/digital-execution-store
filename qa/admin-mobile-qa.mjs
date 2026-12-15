// The seller panel on a phone, held to numbers rather than taste.
//
// Measured before the layout work, at 390px: the stat cards were 101px tall one to a
// row, the first order sat 4.9 screens down, the lede took 80px of the first screen,
// and at 389px the grid fell to a single column with 29px of sideways overflow.
//
// This suite runs qa/admin-mobile-measure.mjs at 360, 390 and 414 and asserts the
// result, so a later style change that undoes any of it fails here.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };

const output = execFileSync('node', ['qa/admin-mobile-measure.mjs', '--widths', '360,390,414', '--json'], {encoding: 'utf8'});
const rows = JSON.parse(output);

/* The first tap must work. A module that awaits before it attaches the submit
   listener lets the browser do a native submit, which reloads the page and swallows
   the attempt; this was a real defect found on a phone. The page now refuses a native
   submit from its first byte, keeps the button disabled until the listener is live,
   and never awaits at the top level. */
const gate = rows[0].gate;
eq(gate.guard, true, 'the gate form refuses a native submit from the first byte of HTML');
eq(gate.enabledAtLoad, true, 'the login button is enabled once the page is ready');
eq(gate.samePage, true, 'a submit on the first screen does not reload the page');
eq(gate.errorShown, true, 'and the in-page error appears, so the handler was live');
const adminHtml = (await import('node:fs')).readFileSync('admin/index.html', 'utf8');
ok(/id="gateForm"[^>]*onsubmit="return false"/.test(adminHtml), 'the guard is in the markup, not added later by script');
ok(/id="gateSubmit"[^>]*disabled/.test(adminHtml), 'the button ships disabled and is opened by the script');
ok(!/^\s*(if \(!\()?await /m.test(adminHtml), 'no top-level await in the panel module');

eq(rows.length, 3, 'the panel was measured at 360, 390 and 414');

for (const row of rows) {
  const at = `${row.width}px`;
  eq(row.columns, 2, `${at}: the stat cards sit two to a row`);
  ok(row.firstCardHeight <= 90, `${at}: the first stat card is ${row.firstCardHeight}px tall, inside the 90px limit (it was 101)`);
  ok(row.screensToFirstOrder < 1, `${at}: the first order is ${row.screensToFirstOrder} screens down, inside the first screen (it was 4.9)`);
  eq(row.overflowX, 0, `${at}: nothing scrolls sideways`);
  ok(row.smallestTarget >= 44, `${at}: the smallest control is ${row.smallestTarget}px, at least 44 (a thumb)`);
  ok(row.targetsUnder44 === 0, `${at}: no control is under 44px`);
  ok(row.stickyElements >= 2, `${at}: the header and the customer search stay put while the panel scrolls (${row.stickyElements} sticky)`);
  ok(row.ledeHeight <= 44, `${at}: the intro paragraph takes ${row.ledeHeight}px, down from 80`);
}

console.log(`PASS ${checks} admin mobile checks: at 360, 390 and 414 the stat cards are two to a row and at most 90px tall, the first order is inside the first screen, nothing scrolls sideways, every control is at least 44px, and the header and search stay put`);
