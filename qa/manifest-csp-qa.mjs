// The manifest the store links must actually load under the store's own CSP.
//
// Every free tool page now carries <link rel="manifest">, and _headers sends
// `default-src 'none'` with no `manifest-src`. Under that policy the browser
// refuses the manifest ("Note that 'manifest-src' was not explicitly set"), so the
// install prompt, the standalone display and the icons never work even though the
// files exist and the markup is right. Nothing else in the suite can see that: the
// page still renders, the worker still registers and the offline reload still
// passes, because a blocked manifest is silent unless you ask the browser for it.
//
// This test asks the browser. It serves the repository with the real _headers and
// reads the manifest back through the DevTools protocol, so a policy that blocks
// it fails here instead of in the owner's browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';
import {readText} from './text-io.mjs';

const root = process.cwd();
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8'};

// Exactly the headers the edge serves, so a policy that would break in production
// breaks here.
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

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };

// Each page links a manifest; the manifest has to arrive and be the one linked.
const PAGES = ['/tools/calculator-suite/', '/tools/pricing-calculator/'];
const browser = await chromium.launch({channel: 'chrome', headless: true});
try {
  for (const pagePath of PAGES) {
    const context = await browser.newContext({viewport: {width: 1280, height: 900}});
    // Record the policy violations the page itself reports, so a blocked manifest
    // fails with the directive that blocked it.
    await context.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        window.__csp.push(`${event.effectiveDirective} <- ${event.blockedURI}`);
      });
    });
    const page = await context.newPage();
    await page.goto(base + pagePath, {waitUntil: 'load'});
    const linked = await page.evaluate(() => document.querySelector('link[rel=manifest]')?.href || '');
    ok(linked.endsWith('/manifest.webmanifest'), `${pagePath}: no manifest link`);

    const client = await context.newCDPSession(page);
    const manifest = await client.send('Page.getAppManifest');
    ok(manifest.url === linked, `${pagePath}: the browser did not take the linked manifest (got "${manifest.url}")`);
    ok((manifest.data || '').length > 0, `${pagePath}: the manifest never reached the browser; the site CSP blocks it. Add manifest-src 'self' to the /* policy in _headers`);
    ok((manifest.errors || []).length === 0, `${pagePath}: manifest errors: ${JSON.stringify(manifest.errors)}`);

    const parsed = JSON.parse(manifest.data);
    ok(typeof parsed.name === 'string' && parsed.name.length > 0, `${pagePath}: manifest has no name`);
    ok(Array.isArray(parsed.icons) && parsed.icons.length > 0, `${pagePath}: manifest has no icons`);

    const violations = await page.evaluate(() => window.__csp);
    ok(violations.length === 0, `${pagePath}: the page reported CSP violations: ${violations.join(' | ')}`);

    await context.close();
  }
  console.log(`PASS ${checks} manifest checks: both free tool pages load their linked manifest under the site CSP, with icons and no policy violations`);
} finally {
  await browser.close();
  server.close();
}
