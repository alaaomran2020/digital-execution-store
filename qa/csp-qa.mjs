// The CSP in _headers, applied for real and driven in a real browser.
//
// A header in a file proves nothing. This test parses the `/*` block out of
// _headers, serves the whole site with exactly those headers, and then loads the
// pages in Chrome over the DevTools protocol:
//   - no CSP violation and no script error in the console on any page;
//   - the policy is actually enforced (an injected inline script must not run);
//   - the cart and the checkout still work under the policy.
//
// /api/* is proxied to qa/commerce-dev-server.mjs, so the commerce pages run the
// same handlers they run in production instead of the static-host notice.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createServer} from './commerce-dev-server.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const root = process.cwd();

/* ---------- the headers, read from the file that ships ---------- */
function blockHeaders(file, pattern) {
  const lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n');
  const out = {};
  let inside = false;
  for (const line of lines) {
    if (line.trim() === pattern) { inside = true; continue; }
    if (!inside) continue;
    if (!line.trim() || line.trim().startsWith('#')) { if (out.__done) break; continue; }
    if (!line.startsWith(' ') && !line.startsWith('\t')) break;
    const [name, ...rest] = line.trim().split(':');
    out[name.toLowerCase()] = rest.join(':').trim();
  }
  return out;
}

const headers = blockHeaders('_headers', '/*');
ok(headers['content-security-policy'], 'the /* block carries a Content-Security-Policy');
ok(headers['content-security-policy'].includes("script-src 'self'"), 'script-src is self only');
ok(!headers['content-security-policy'].includes("script-src 'self' 'unsafe-inline'"), 'script-src does not allow unsafe-inline');
ok(headers['content-security-policy'].includes('https://static.cloudflareinsights.com'), 'the Cloudflare RUM beacon the edge injects is allowed, not blocked');
ok(headers['content-security-policy'].includes("connect-src 'self' https://cloudflareinsights.com"), 'and the endpoint it reports to is allowed');
eq(headers['x-frame-options'], 'DENY', 'X-Frame-Options is DENY');
eq(headers['x-content-type-options'], 'nosniff', 'X-Content-Type-Options is nosniff');
ok(Boolean(headers['referrer-policy']), 'a Referrer-Policy is set');
eq(headers['permissions-policy'], 'camera=(), microphone=(), geolocation=()', 'Permissions-Policy is set');

const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml'};

/* ---------- the API runs on its own port; the site is served with the CSP ---------- */
const API_PORT = 5900 + Math.floor(Math.random() * 60);
const PORT = API_PORT + 60;
const {server: api} = createServer({SELLER_PASSPHRASE: 'csp-pass', DOWNLOAD_SECRET: 'csp-secret'});
await new Promise((r) => api.listen(API_PORT, '127.0.0.1', r));

const site = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    // The site and the API sit on different local ports, so the browser's Origin
    // would fail the handler's same-origin check. The proxy is the same origin in
    // production, so the header is dropped here and the check still runs on the
    // real host in production.
    const forwarded = {...req.headers};
    delete forwarded.origin;
    delete forwarded.referer;
    delete forwarded.host;
    const upstream = await fetch(`http://127.0.0.1:${API_PORT}${url.pathname}${url.search}`, {
      method: req.method,
      headers: forwarded,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
    });
    const body = Buffer.from(await upstream.arrayBuffer());
    const out = {};
    upstream.headers.forEach((value, key) => { if (!['content-encoding', 'content-length', 'transfer-encoding'].includes(key)) out[key] = value; });
    res.writeHead(upstream.status, out);
    res.end(body);
    return;
  }
  let target = decodeURIComponent(url.pathname);
  if (target.endsWith('/')) target += 'index.html';
  const file = path.join(root, target);
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, {'content-type': 'text/html; charset=utf-8', ...headers});
    res.end(fs.readFileSync(path.join(root, '404.html')));
    return;
  }
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, {'content-type': type, ...headers});
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => site.listen(PORT, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${PORT}`;

/* ---------- Chrome ---------- */
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=/tmp/csp-${Date.now()}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
let wsUrl = null;
chrome.stderr.on('data', (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m && !wsUrl) wsUrl = m[0]; });
for (let i = 0; i < 200 && !wsUrl; i += 1) await sleep(100);
if (!wsUrl) { site.close(); api.close(); chrome.kill('SIGKILL'); throw new Error('chrome did not start'); }
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
let violations = [];
let errors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Log.entryAdded') {
    const entry = msg.params.entry;
    const text = String(entry.text || '');
    if (entry.source === 'security' || /Content Security Policy|Refused to/i.test(text)) violations.push(text.slice(0, 220));
    // A 401 from /api/auth/me is the site's own backend probe, and a 404 for a
    // missing asset is the static host answering; neither is a script error.
    else if (entry.level === 'error' && !/Failed to load resource/i.test(text)) errors.push(text.slice(0, 220));
  }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(String(msg.params?.exceptionDetails?.exception?.description || 'exception').slice(0, 220));
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(String(msg.params.args?.[0]?.value ?? '').slice(0, 220));
  if (msg.id && pending.has(msg.id)) { const {resolve, reject} = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, {resolve, reject}); ws.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})})); });
const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
const call = (m, p) => send(m, p, sessionId);
await call('Page.enable');
await call('Runtime.enable');
await call('Log.enable');
await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 900, deviceScaleFactor: 2, mobile: true});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};

/* ---------- every page the buyer can reach ---------- */
const pages = ['/', '/products/', '/products/restock-desk/', '/guides/', '/cart/', '/order/', '/delivery/', '/account/', '/reset/', '/after-purchase/business/'];
for (const page of pages) {
  violations = []; errors = [];
  await call('Page.navigate', {url: BASE + page});
  await sleep(1100);
  eq(violations.length, 0, `${page}: no CSP violation${violations.length ? ' — ' + violations[0] : ''}`);
  eq(errors.length, 0, `${page}: no script error${errors.length ? ' — ' + errors[0] : ''}`);
}

/* ---------- the policy is enforced, not just present ---------- */
await call('Page.navigate', {url: BASE + '/'});
await sleep(900);
const injected = await ev(`(function(){window.__inlineRan=false;const s=document.createElement('script');s.textContent='window.__inlineRan=true';document.head.appendChild(s);return window.__inlineRan;})()`);
eq(injected, false, 'an inline script injected at runtime does not run: script-src is enforced');
const handlerRan = await ev(`(function(){window.__handlerRan=false;const b=document.createElement('button');b.setAttribute('onclick','window.__handlerRan=true');document.body.appendChild(b);b.click();return window.__handlerRan;})()`);
eq(handlerRan, false, 'an inline event handler does not run either');

/* ---------- the checkout still works under the policy ---------- */
violations = []; errors = [];
await call('Page.navigate', {url: `${BASE}/cart/?add=restock-desk`});
await sleep(1200);
eq(await ev("document.getElementById('cxAmount').textContent"), '299 جنيه', 'the cart renders the amount under the policy');
await ev("document.getElementById('cxName').value='عميل'");
await ev("document.getElementById('cxPhone').value='01000000002'");
await ev("document.getElementById('checkoutForm').requestSubmit()");
await sleep(1800);
eq(await ev('location.pathname'), '/order/', 'the order is created and the buyer lands on the order page');
ok((await ev('document.body.innerText')).includes('فودافون كاش'), 'and the payment instructions render');
eq(violations.length, 0, `checkout: no CSP violation${violations.length ? ' — ' + violations[0] : ''}`);
eq(errors.length, 0, `checkout: no script error${errors.length ? ' — ' + errors[0] : ''}`);

/* ---------- the www redirect rule is well formed ---------- */
const redirects = fs.readFileSync(path.join(root, '_redirects'), 'utf8');
const rule = redirects.split('\n').find((line) => line.trim() && !line.trim().startsWith('#'));
ok(/^https:\/\/www\.digital-execution\.cc\/\* https:\/\/digital-execution\.cc\/:splat 301$/.test(rule.trim()), 'the www rule is a 301 to the apex with the path preserved');

ws.close();
chrome.kill('SIGKILL');
site.close();
api.close();
console.log(`PASS ${checks} CSP checks: the /* block in _headers is served and enforced in a real browser, no page logs a violation or a script error, inline scripts and handlers do not run, and the checkout completes under the policy`);
