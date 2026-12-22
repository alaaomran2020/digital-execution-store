// The same pages have to survive the host that has no functions: GitHub Pages.
// This serves the repo as plain files (no /api at all) and checks that each
// commerce page explains itself instead of showing a form that cannot work.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const root = process.cwd();
const PORT = 5700 + Math.floor(Math.random() * 200);
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2'};

// A static host: files only. Anything under /api/ is simply not there, and a
// missing file answers 404 with the site's own 404 page, exactly like Pages.
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let target = decodeURIComponent(url.pathname);
  if (target.endsWith('/')) target += 'index.html';
  const file = path.join(root, target);
  if (url.pathname.startsWith('/api/') || !file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    const notFound = path.join(root, '404.html');
    res.writeHead(404, {'content-type': 'text/html; charset=utf-8'});
    res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : 'not found');
    return;
  }
  res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'});
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const CHROME = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].filter(Boolean).find((candidate) => fs.existsSync(candidate)) || 'google-chrome';
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=/tmp/static-${Date.now()}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params?.exceptionDetails?.exception?.description || 'exception');
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(String(msg.params.args?.[0]?.value ?? ''));
  if (msg.id && pending.has(msg.id)) { const {resolve, reject} = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, {resolve, reject}); ws.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})})); });
const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
const call = (m, p) => send(m, p, sessionId);
await call('Page.enable');
await call('Runtime.enable');
await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 900, deviceScaleFactor: 2, mobile: true});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
const go = async (p) => { await call('Page.navigate', {url: `http://127.0.0.1:${PORT}${p}`}); await sleep(900); };

const NOTICE = 'محتاجة سيرفر';
/* The account and reset pages are closed notices now (accounts cannot run on this
   deployment), so they explain themselves in their own words. */
const CLOSED = 'مش محتاج';
for (const page of ['/cart/?add=restock-desk', '/account/', '/reset/?t=whatever', '/admin/']) {
  await go(page);
  const text = await ev('document.body.innerText');
  const expected = page === '/account/' || page.startsWith('/reset/') ? CLOSED : NOTICE;
  ok(text.includes(expected), `${page} explains itself instead of failing (${expected})`);
  ok(!text.includes('500') && !text.includes('Failed to fetch'), `${page} shows no raw error text`);
  const overflow = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  ok(overflow <= 1, `${page} has no horizontal overflow at 390px`);
}

// the order page is reachable from a stale link on a static host too
await go('/order/?ref=DE-000000-XXXX');
ok((await ev('document.body.innerText')).length > 0, 'the order page renders something on a static host');

eq(consoleErrors.length, 0, 'no console errors on a static host: ' + consoleErrors.slice(0, 2).join(' | '));

console.log(`PASS ${checks} static-host checks: every commerce page explains itself without a backend, no raw errors, no overflow, no console errors`);
ws.close();
chrome.kill('SIGKILL');
server.close();
