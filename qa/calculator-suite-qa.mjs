// Static checks for the offline Calculator Suite page.
//
// The page is generated from the download the store publishes, so the two cannot
// disagree about the maths. What this file holds down is everything around that:
// the page is a page and not an inline-script document the CSP would break, the
// manifest is real, the service worker precaches files that exist, and the worker
// is scoped to /tools/ so it can never serve a stale store page.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PUBLIC_BUILD, PAGE_DIR, renderSuite} from './calculator-suite-build.mjs';
import {readText} from './text-io.mjs';

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };

const page = readText(`${PAGE_DIR}/index.html`);
const css = readText(`${PAGE_DIR}/suite.css`);
const app = readText(`${PAGE_DIR}/app.js`);
const sw = readText('tools/sw.js');
const manifest = JSON.parse(readText(`${PAGE_DIR}/manifest.webmanifest`));
const download = readText(PUBLIC_BUILD);
const linked = ['index.html', 'tools/index.html'].map((file) => readText(file)).join('\n');

// 1. The page is the published build, byte for byte, through the generator.
for (const [file, expected] of renderSuite()) {
  ok(readText(file) === expected, `${file} drifted from ${PUBLIC_BUILD}; run node qa/calculator-suite-build.mjs --write`);
}
const downloadScript = download.slice(download.lastIndexOf('<script>') + '<script>'.length, download.lastIndexOf('</script>')).trim();
ok(app.includes(downloadScript), 'app.js must contain the published download script unchanged');
ok(download.includes('Calculator Suite Free v1.2.0'), 'public build version changed; update PUBLIC_BUILD and the public links together');

// 2. CSP-safe: no inline script, no inline event handler, one external app script.
ok(!/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i.test(page), 'page must not carry an inline script under script-src self');
ok(!/\son(?:click|change|submit|input|load)=/i.test(page), 'page must not carry inline event handlers');
ok(/<script src="\/tools\/calculator-suite\/app\.js" defer><\/script>/.test(page), 'app script tag missing');
ok(/<script src="\/tools\/register-sw\.js" defer><\/script>/.test(page), 'offline registration missing');
ok(/<link rel="manifest" href="\/tools\/calculator-suite\/manifest\.webmanifest">/.test(page), 'manifest link missing');
ok(/<link rel="canonical" href="https:\/\/digital-execution\.cc\/tools\/calculator-suite\/">/.test(page), 'canonical missing');
ok(/<meta name="robots" content="noindex,follow">/.test(page), 'the utility page must stay noindex,follow');
// The app carries a second h1 inside its print-only report, exactly as the
// download does; on screen only the hero heading is rendered.
const onScreen = page.replace(/<section class="print-report"[\s\S]*?<\/section>/, '');
ok((onScreen.match(/<h1\b/g) || []).length === 1, 'page needs exactly one rendered h1');
ok(/<h1>احسبها واحفظها\. كله ببلاش\.<\/h1>/.test(page), 'hero heading missing');

// 3. Manifest and icons are real files the worker can cache.
for (const icon of manifest.icons) {
  const file = icon.src.slice(1);
  ok(fs.existsSync(file), `manifest icon missing: ${icon.src}`);
  if (!icon.sizes.includes('x')) continue;
  const size = Number(icon.sizes.split('x')[0]);
  const header = fs.readFileSync(file).subarray(16, 24);
  ok(header.readUInt32BE(0) === size && header.readUInt32BE(4) === size, `${file} is not ${icon.sizes}`);
}
ok(manifest.start_url === '/tools/calculator-suite/' && manifest.scope === '/tools/calculator-suite/', 'manifest start_url/scope must stay on the suite');
ok(manifest.display === 'standalone' && manifest.dir === 'rtl' && manifest.lang === 'ar', 'manifest display/dir/lang');

// 4. The worker caches exactly this page's files and nothing from the store.
const precache = [...sw.matchAll(/'(\/[^']+)'/g)].map((m) => m[1]).filter((url) => !url.startsWith('/tools/') || url === '/tools/calculator-suite/' || url.startsWith('/tools/calculator-suite/'));
for (const url of precache) ok(fs.existsSync(url.slice(1)), `service worker precaches a missing file: ${url}`);
ok(precache.includes('/tools/calculator-suite/'), 'service worker must precache the suite page');
const scopedUrls = [...sw.matchAll(/'\/([^']+)'/g)].map((m) => '/' + m[1]).filter((url) => url !== '/tools/' && !url.startsWith('de-'));
ok(scopedUrls.every((url) => url.startsWith('/tools/calculator-suite/') || ['/tools/register-sw.js', '/tools/manifest.webmanifest', '/favicon/favicon.svg'].includes(url)), 'worker may only name the suite files, the shared registrar and its icons');
ok(/register\('\/tools\/sw\.js',\s*\{scope: '\/tools\/'\}\)/.test(readText('tools/register-sw.js')), 'the shared registrar must register the worker on /tools/');
ok(!/caches\.put/.test(sw), 'worker must not write arbitrary responses into the cache');
ok(!/\/products\/|\/checkout\/|\/admin\//.test(sw), 'worker must never touch store routes');
ok(/\.strip\{/.test(css), 'page chrome styles missing');

// 5. The hub offers it, and the download it names is the one that exists.
ok(linked.includes('href="/tools/calculator-suite/"'), 'the free tools hub must link the suite page');
ok(linked.includes(`href="/${PUBLIC_BUILD}"`), `public pages must link the published build ${PUBLIC_BUILD}`);
ok(fs.existsSync(PUBLIC_BUILD), 'published build missing');

// 6. Every free tool page offers the same install and offline readiness.
for (const file of ['tools/index.html', 'tools/pricing-calculator/index.html', 'tools/break-even-calculator/index.html', 'tools/inventory-health-check/index.html']) {
  const html = readText(file);
  ok(/<link rel="manifest" href="\/tools\/manifest\.webmanifest">/.test(html), `${file}: tools manifest link missing`);
  ok(/<script src="\/tools\/register-sw\.js" defer><\/script>/.test(html), `${file}: shared registrar missing`);
}
const toolsManifest = JSON.parse(readText('tools/manifest.webmanifest'));
ok(toolsManifest.start_url === '/tools/' && toolsManifest.scope === '/tools/', 'tools manifest start_url/scope must stay on /tools/');
ok(fs.existsSync('tools/register-sw.js') && fs.existsSync('tools/manifest.webmanifest'), 'tools manifest or registrar missing');
ok(!fs.existsSync(`${PAGE_DIR}/offline.js`), 'the old page-only registrar should be gone');

console.log(`PASS ${checks} Calculator Suite checks: generated from ${PUBLIC_BUILD}, CSP-safe, manifest and icons real, worker scoped to /tools/, hub linked`);
