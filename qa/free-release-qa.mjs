import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(path, 'utf8');
const root = read('index.html');
const tools = read('tools/index.html');
// Transport as text/plain prevents Cloudflare from injecting analytics scripts into
// the byte-for-byte offline HTML file. Browser saves the .html filename via download.
const freePath = 'downloads/Calculator_Suite_Free_v1.2.0.txt';
const free = read(freePath);
const products = read('products/index.html');
const flag = JSON.parse(read('data/storefront-mode.json'));
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const href = '/downloads/Calculator_Suite_Free_v1.2.0.txt';

// Two of these describe the paused storefront; the rest are about the free download
// and hold whatever the storefront is doing. The owner opened the storefront on
// 2026-12-12, so the paused assertions are reported as a skip rather than a failure.
if (flag.productsVisible === false) {
  ok(products.includes('عرض المنتجات متوقف حاليًا'), 'Do not unpause the products route');
  ok(products.includes('noindex,nofollow'), 'Paid product catalog must remain noindex');
} else {
  console.log('SKIP paused-storefront assertions: the catalogue is public by the owner\'s decision of 2026-12-12 (productsVisible: true).');
}
ok(root.includes('href="' + href + '"'), 'Homepage Free download is missing');
ok(tools.includes('href="' + href + '"'), 'Tools page Free download is missing');
ok(root.includes('download="Calculator_Suite_Free_v1.2.0.html"'), 'Homepage must download, not just navigate');
ok(tools.includes('download="Calculator_Suite_Free_v1.2.0.html"'), 'Tool hub must download, not just navigate');
ok(!fs.existsSync('downloads/Calculator_Suite_Free_v1.2.0.html'), 'Avoid inline HTML response that Cloudflare modifies with analytics');
ok(free.includes('Calculator Suite Free v1.2.0'), 'Free edition/version is missing');
ok(free.includes('حاسبة تسعير المنتج'), 'Basic pricing calculator missing');
ok(free.includes('حاسبة نقطة التعادل'), 'Break-even calculator missing');
ok(free.includes('بدون اشتراك') || free.includes('دون اشتراك') || free.includes('من غير اشتراك'), 'No-subscription policy missing');
ok(free.includes('بدون تثبيت') || free.includes('نت بعد التنزيل'), 'Offline instructions missing');
ok(free.includes('استفسر عن الترقية عبر واتساب'), 'Optional upgrade link missing');
ok(free.includes('https://wa.me/201011673107'), 'Wrong upgrade phone');
ok(free.includes('localStorage.setItem') && free.includes('localStorage.getItem'), 'Local save and restore missing');
ok(free.includes('Calculator_Suite_Free_Results.xlsx'), 'Real Excel download missing');
ok(free.includes('window.print()') && free.includes('@media print'), 'PDF print formatting missing');
ok(free.includes('confirm('), 'Delete stored results must require confirmation');
ok(free.includes('history-status'), 'Storage availability warning missing');
ok(free.includes('Calculator_Suite_Free_Backup.json'), 'Portable JSON backup download missing');
ok(free.includes('digital-execution-calculator-free-backup'), 'Versioned portable backup format missing');
ok(free.includes('file.size>256000') && free.includes('backup.records.every(validRecord)'), 'Restore size/schema checks missing');
ok(free.includes('استرجاع بيستبدل') || free.includes('الاسترجاع بيستبدل'), 'Overwrite warning for restore missing');
ok(!/<script[^>]+src=/i.test(free), 'Free app must not load external scripts');
ok(!/<link[^>]+rel="stylesheet"/i.test(free), 'Free app must not require external CSS');
ok(!/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/.test(free), 'Free app unexpectedly needs an API/network');
ok(!/DELIVERY_ADMIN_TOKEN|PRIVATE_FILES/i.test(free), 'Worker secrets/bindings must not be included');
// While the storefront is paused, a Free promotion must not quietly advertise the
// paid catalogue. With the catalogue open, linking it from the home page is the
// storefront working as designed, so this check belongs to the paused state.
if (flag.productsVisible === false) {
  ok(!/\/products\//.test(root) && !/\/products\//.test(tools), 'Paid products must not be linked from public Free promotions');
} else {
  console.log('SKIP the free-promotion link rule: the catalogue is public, so the home page links it by design.');
}
ok(!/calculator-suite-starter|calculator-suite-professional/.test(root + tools), 'No paid SKU exposed on public pages');
ok(!/\.(zip|7z|rar)["']/.test(root + tools), 'No paid archive URLs');
ok(!fs.existsSync('downloads/starter.zip') && !fs.existsSync('downloads/professional.zip'), 'Paid products must not be in downloads');
ok(fs.statSync(freePath).size < 100000, 'Free download too large');
const scripts = [...free.matchAll(/<script>([\s\S]*?)<\/script>/g)];
ok(scripts.length === 1, 'Free app must have one self-contained script');
new vm.Script(scripts[0][1], { filename: freePath }); checks++;
console.log('PASS ' + checks + ' free-download safety and packaging checks' + (flag.productsVisible === false ? '; paid products remain hidden' : '; the storefront is open by the owner\'s decision'));
await import('./free-history-persistence-qa.mjs');
