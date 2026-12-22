// The offline promise, tested in a real browser.
//
// Serves the repository with the store's real CSP and security headers, opens the
// Calculator Suite page in Chrome, calculates and saves, then cuts the network at
// the browser and reloads. Offline the page must still open, still calculate and
// still show the saved history. Screenshots of the desktop and phone layouts are
// written to artifacts/calculator-suite-offline/ as evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';
import {readText} from './text-io.mjs';

const root = process.cwd();
const OUT = path.join(root, 'artifacts/calculator-suite-offline');
fs.mkdirSync(OUT, {recursive: true});

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'};
// Exactly the policy the edge serves for /*, so a page that would break in
// production breaks here.
const headers = {};
for (const line of readText('_headers').split('\n')) {
  const m = line.match(/^\s{2}([A-Za-z-]+):\s*(.+)$/);
  if (m && !headers[m[1]]) headers[m[1]] = m[2].trim();
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, {'content-type': 'text/html; charset=utf-8', ...headers});
    res.end('<h1>404</h1>');
    return;
  }
  res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', ...headers});
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const ascii = (text) => String(text)
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u066C\u060C,]/g, '');
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };

const browser = await chromium.launch({channel: 'chrome', headless: true});
try {
  const context = await browser.newContext({viewport: {width: 1280, height: 900}, serviceWorkers: 'allow', acceptDownloads: true});
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push('pageerror: ' + error.message));
  page.on('console', (msg) => { if (/content security policy|refused to/i.test(msg.text())) problems.push('csp: ' + msg.text()); });
  page.on('requestfailed', (request) => { if (!request.url().includes('cloudflareinsights')) problems.push('requestfailed: ' + request.url()); });

  await page.goto(base + '/tools/calculator-suite/', {waitUntil: 'load'});
  ok(await page.locator('#pricing-form').isVisible(), 'suite did not render online');
  ok((await page.locator('h1').first().innerText()).includes('احسبها'), 'hero heading missing');

  // The worker registers, installs and takes control of the page.
  await page.evaluate(() => navigator.serviceWorker.ready.then((registration) => !!registration.active));
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
    await page.reload({waitUntil: 'load'});
  }
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker never took control of the page');
  const scope = await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r && r.scope));
  ok(scope === base + '/tools/', `worker scope wrong: ${scope}`);

  // Online: calculate and save both tools.
  const fill = async (form, values) => {
    for (const [name, value] of Object.entries(values)) await page.locator(`#${form} [name="${name}"]`).fill(String(value));
    await page.locator(`#${form} button[type=submit]`).click();
  };
  await fill('pricing-form', {cost: 100, shipping: 10, extra: 0, markup: 30});
  const box = await page.evaluate(() => { const el = document.getElementById('pricing-result'); const cs = getComputedStyle(el); return {display: cs.display, clipped: el.scrollHeight - el.clientHeight}; });
  ok(box.display === 'block' && box.clipped <= 1, `result box is inline or clipped: ${JSON.stringify(box)}`);
  const pricing = ascii(await page.locator('#pricing-result').innerText());
  ok(pricing.includes('143'), `pricing result wrong: ${pricing}`);
  await page.locator('#save-pricing').click();
  await fill('break-form', {fixed: 10000, sale: 200, variable: 120});
  const breaking = ascii(await page.locator('#break-result').innerText());
  ok(breaking.includes('125'), `break-even result wrong: ${breaking}`);
  await page.locator('#save-break').click();
  ok(await page.locator('#history-list li').count() === 2, 'saved history should hold two rows online');
  await page.screenshot({path: path.join(OUT, 'desktop-online.png'), fullPage: false});

  // Offline: the same page, served from the cache, with the history intact.
  await context.setOffline(true);
  await page.reload({waitUntil: 'load'});
  ok(await page.locator('#pricing-form').isVisible(), 'suite did not open offline');
  ok(await page.locator('#history-list li').count() === 2, 'saved history missing after an offline reload');
  await fill('pricing-form', {cost: 250, shipping: 25, extra: 0, markup: 20});
  const offlinePricing = ascii(await page.locator('#pricing-result').innerText());
  ok(offlinePricing.includes('330'), `pricing did not calculate offline: ${offlinePricing}`);
  await fill('break-form', {fixed: 4000, sale: 150, variable: 100});
  const offlineBreak = ascii(await page.locator('#break-result').innerText());
  ok(offlineBreak.includes('80'), `break-even did not calculate offline: ${offlineBreak}`);
  ok(await page.evaluate(() => !navigator.onLine), 'browser should still be offline');
  ok((await page.locator('#offline-state').innerText()).includes('من غير إنترنت'), 'offline badge did not report the offline state');
  await page.screenshot({path: path.join(OUT, 'desktop-offline.png'), fullPage: false});

  // The phone layout, offline too.
  const phone = await context.newPage();
  await phone.setViewportSize({width: 390, height: 844});
  await phone.goto(base + '/tools/calculator-suite/', {waitUntil: 'load'});
  ok(await phone.locator('#pricing-form').isVisible(), 'suite did not render at 390px offline');
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(overflow <= 1, `horizontal scroll at 390px: ${overflow}px`);
  await phone.screenshot({path: path.join(OUT, 'phone-offline.png'), fullPage: false});
  await context.setOffline(false);

  // A visitor who lands straight on another free tool gets the worker too.
  const toolPage = await context.newPage();
  await toolPage.goto(base + '/tools/pricing-calculator/', {waitUntil: 'load'});
  const toolScope = await toolPage.evaluate(() => navigator.serviceWorker.ready.then((registration) => registration && registration.scope));
  ok(toolScope === base + '/tools/', `pricing calculator did not register the worker: ${toolScope}`);
  const toolManifest = await toolPage.evaluate(() => document.querySelector('link[rel=manifest]')?.href || '');
  ok(toolManifest === base + '/tools/manifest.webmanifest', `pricing calculator manifest wrong: ${toolManifest}`);
  await toolPage.close();


  ok(problems.length === 0, 'page reported problems: ' + problems.join(' | '));
  console.log(`PASS ${checks} offline checks: suite opens, calculates and keeps its history with the network cut, at 1280px and 390px; screenshots in artifacts/calculator-suite-offline/`);
} finally {
  await browser.close();
  server.close();
}
