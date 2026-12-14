// Measures the admin panel on a phone, so a layout change is a number before it is an
// opinion. Prints one row per width: how many stat cards fit in a row, how tall the
// first card is, how many screens you scroll before the first order, whether anything
// overflows sideways, and the smallest touch target.
//
//   node qa/admin-mobile-measure.mjs                 # 360, 390, 414
//   node qa/admin-mobile-measure.mjs --widths 360,390,414 --json
import {spawn} from 'node:child_process';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';

const args = process.argv.slice(2);
const widthsArg = args.includes('--widths') ? args[args.indexOf('--widths') + 1] : '360,390,414';
const widths = widthsArg.split(',').map(Number);
const asJson = args.includes('--json');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PASS = 'measure-pass';
const store = memoryKV();
const {server} = createServer({ORDERS: store, FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'measure-secret'});
const port = 8900 + Math.floor(Math.random() * 90);
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${port}`;

// a store with enough in it to look like a working one
await fetch(`${base}/api/admin/upload?slug=restock-desk`, {method: 'PUT', headers: {'x-seller-passphrase': PASS, 'content-type': 'application/zip'}, body: Buffer.from('PK-measure')});
for (let i = 0; i < 6; i += 1) {
  const created = await (await fetch(`${base}/api/orders`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({items: [{slug: 'restock-desk', qty: 1}], customer: {name: `عميل ${i}`, phone: `0100000007${i}`, email: `buyer${i}@example.com`}})})).json();
  if (i < 3) await fetch(`${base}/api/admin/confirm`, {method: 'POST', headers: {'content-type': 'application/json', 'x-seller-passphrase': PASS}, body: JSON.stringify({reference: created.reference})});
}

const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port + 1}`, `--user-data-dir=/tmp/measure-${Date.now()}`], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (data) => { const match = String(data).match(/ws:\/\/\S+/); if (match && !wsUrl) wsUrl = match[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
const socket = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let id = 0;
const pending = new Map();
socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) { const {resolve, reject} = pending.get(message.id); pending.delete(message.id); message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result); }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, {resolve, reject}); socket.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})})); });
const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
const call = (method, params) => send(method, params, sessionId);
await call('Page.enable', {});
await call('Runtime.enable', {});

const rows = [];
for (const width of widths) {
  await call('Emulation.setDeviceMetricsOverride', {width, height: 844, deviceScaleFactor: 2, mobile: false});
  await call('Page.navigate', {url: `${base}/admin/`});
  await sleep(900);
  // Before signing in: the gate must answer the very first tap. A short password
  // must produce the in-page error, on the same page, with no reload.
  const gateProbe = await call('Runtime.evaluate', {
    expression: `(async () => {
      const before = location.href;
      const form = document.getElementById('gateForm');
      const button = document.getElementById('gateSubmit');
      const error = document.getElementById('gateError');
      const enabledAtLoad = !!(button && !button.disabled);
      const guard = !!(form && form.getAttribute('onsubmit'));
      document.getElementById('pass').value = 'ab';
      form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
      await new Promise((resolve) => setTimeout(resolve, 400));
      return {enabledAtLoad, guard, samePage: location.href === before, errorShown: !!(error && !error.hidden && error.textContent.trim().length > 0)};
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  await call('Runtime.evaluate', {expression: `document.getElementById('pass').value='${PASS}';document.getElementById('gateForm').requestSubmit()`, awaitPromise: true});
  await sleep(1800);
  const measured = await call('Runtime.evaluate', {
    expression: `(() => {
      const stat = document.querySelector('#summaryCards > *');
      const orders = document.querySelector('#orders .cx-card');
      const buttons = [...document.querySelectorAll('button, .ds-btn, input')].filter((el) => el.offsetParent !== null);
      const targets = buttons.map((el) => Math.round(Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height)));
      const grid = getComputedStyle(document.getElementById('summaryCards'));
      const columns = grid.gridTemplateColumns.split(' ').filter(Boolean).length;
      const lede = document.querySelector('.commerce-lede');
      const sticky = [...document.querySelectorAll('*')].filter((el) => getComputedStyle(el).position === 'sticky').length;
      return {
        width: window.innerWidth,
        columns,
        firstCardHeight: stat ? Math.round(stat.getBoundingClientRect().height) : null,
        firstOrderTop: orders ? Math.round(orders.getBoundingClientRect().top + window.scrollY) : null,
        screensToFirstOrder: orders ? Math.round(((orders.getBoundingClientRect().top + window.scrollY) / window.innerHeight) * 10) / 10 : null,
        overflowX: Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
        smallestTarget: targets.length ? Math.min(...targets) : null,
        targetsUnder44: targets.filter((size) => size < 44).length,
        ledeHeight: lede ? Math.round(lede.getBoundingClientRect().height) : null,
        stickyElements: sticky,
        docHeight: Math.round(document.documentElement.scrollHeight),
        widest: [...document.querySelectorAll('body *')].map((el) => ({tag: el.tagName + (el.id ? '#' + el.id : ''), right: Math.round(el.getBoundingClientRect().right), width: Math.round(el.getBoundingClientRect().width)})).filter((el) => el.right > window.innerWidth + 1).slice(0, 3),
        deep: [...document.querySelectorAll('#summaryCard *')].filter((el) => el.getBoundingClientRect().width > 330).map((el) => ({tag: el.tagName + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : ''), w: Math.round(el.getBoundingClientRect().width), sw: el.scrollWidth, cw: el.clientWidth})).slice(0, 5),
        cards: [...document.querySelectorAll('#summaryCards > *')].map((el) => ({text: (el.textContent || '').trim().slice(0, 22), sw: el.scrollWidth, cw: el.clientWidth, ws: getComputedStyle(el.querySelector('h3') || el).whiteSpace, fs: getComputedStyle(el.querySelector('h3') || el).fontSize})),
        scrollers: [...document.querySelectorAll('body *')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => ({tag: el.tagName + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : ''), sw: el.scrollWidth, cw: el.clientWidth, text: (el.textContent || '').trim().slice(0, 30)})).slice(0, 4),
      };
    })()`, returnByValue: true,
  });
  rows.push({...measured.result.value, gate: gateProbe.result.value});
}

if (asJson) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log('width  cols  cardH  orderTop  screens  overflow  minTarget  under44  ledeH  sticky  docH');
  for (const row of rows) {
    console.log(`${String(row.width).padEnd(6)} ${String(row.columns).padEnd(5)} ${String(row.firstCardHeight).padEnd(5)} ${String(row.firstOrderTop).padEnd(8)} ${String(row.screensToFirstOrder).padEnd(8)} ${String(row.overflowX).padEnd(9)} ${String(row.smallestTarget).padEnd(10)} ${String(row.targetsUnder44).padEnd(8)} ${String(row.ledeHeight).padEnd(5)} ${String(row.stickyElements).padEnd(6)} ${row.docHeight}`);
  }
}
socket.close();
chrome.kill('SIGKILL');
server.close();
