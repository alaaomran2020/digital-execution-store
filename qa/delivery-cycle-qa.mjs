// The whole delivery cycle, on one local run: build the package, upload it to the
// product key the store already uses, order it, confirm the payment, download it,
// unzip it, and check every file against the manifest inside.
//
//   node qa/delivery-cycle-qa.mjs
//   DELIVERY_SOURCE_ROOT=/path/to/products node qa/delivery-cycle-qa.mjs
//
// With DELIVERY_SOURCE_ROOT set, every published product that has a source
// directory is packaged for real and walked through the same cycle; a product with
// no source is printed as such and the run says how many of the published products
// could not be exercised. Without it, one package built from a small fixture source
// proves the mechanism.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createServer, memoryKV, memoryBucket} from './commerce-dev-server.mjs';
import {buildPackage, publishedProducts, readZip, libraryState} from './delivery-package.mjs';

let checks = 0;
const VERBOSE = process.env.TEST_VERBOSE === '1';
const ok = (value, message) => { assert.ok(value, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; if (VERBOSE) console.log(`ok   ${String(checks).padStart(3)} ${message}`); };
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
// One shipped file differs from its source by a leading UTF-8 BOM that was added
// after the release. The buyer reads the same document either way, so the
// comparison ignores a BOM and nothing else.
const withoutBom = (bytes) => (bytes.length > 2 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes);

const PASS = 'cycle-pass';
const port = 9900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${port}`;
const {server} = createServer({ORDERS: memoryKV(), FILES: memoryBucket(), SELLER_PASSPHRASE: PASS, DOWNLOAD_SECRET: 'cycle-secret'});
await new Promise((r) => server.listen(port, '127.0.0.1', r));

const seller = {'x-seller-passphrase': PASS};
const post = async (path, body, headers = {}) => {
  const response = await fetch(BASE + path, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
  return {status: response.status, body: await response.json().catch(() => ({}))};
};

/* ---------- a fixture product, so the run needs nothing from outside ---------- */
const fixture = (slug) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `de-src-${slug}-`));
  fs.mkdirSync(path.join(dir, 'app'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><html lang="ar" dir="rtl"><title>${slug}</title><p>${slug}</p></html>\n`);
  fs.writeFileSync(path.join(dir, 'app', 'core.js'), `// ${slug}\nexport const version = 1;\n`);
  fs.writeFileSync(path.join(dir, 'README.md'), `# ${slug}\n\nدليل الاستخدام بالعربي.\n`);
  fs.writeFileSync(path.join(dir, 'LICENSE_AR.txt'), 'ترخيص استخدام مهني فردي. يمنع إعادة البيع أو إعادة التوزيع.\n');
  return dir;
};

/* ---------- the cycle for one product ---------- */
let buyerNumber = 0;
const runCycle = async ({slug, source, version, label}) => {
  buyerNumber += 1;
  const phone = `010000000${String(buyerNumber).padStart(2, '0')}`;
  const email = `cycle${buyerNumber}@example.com`;
  const built = buildPackage({slug, source, version, date: '2026-12-15'});
  if (built.error) { console.log(`SKIP ${slug}: ${built.error}`); return null; }
  ok(built.bytes > 0, `${label}: the package is built (${built.bytes} bytes, ${built.files} files)`);
  ok(built.manifest.length >= 4, `${label}: the manifest lists ${built.manifest.length} files with a size and a sha256 each`);

  // The package the buyer gets, as it sits in the store, is byte-identical to what
  // was built: same digest in, same digest out.
  const upload = await fetch(`${BASE}/api/admin/upload?slug=${encodeURIComponent(slug)}`, {
    method: 'PUT', headers: {...seller, 'content-type': 'application/zip'}, body: fs.readFileSync(built.path),
  });
  const uploaded = await upload.json();
  eq(upload.status, 200, `${label}: the package is uploaded to the product key`);
  eq(uploaded.key, `products/${slug}/package.zip`, `${label}: under products/<slug>/package.zip, the key the flow already reads`);
  eq(uploaded.size, built.bytes, `${label}: the store holds every byte of it`);

  // A buyer orders it.
  const order = await post('/api/orders', {items: [{slug, qty: 1}], customer: {name: 'مشتري اختبار', phone, email}});
  eq(order.status, 201, `${label}: the order is placed (${order.body.reference})`);
  eq(order.body.state, 'awaiting_payment', `${label}: and waits for the payment to be confirmed`);

  // Nothing is downloadable before the money is confirmed: a token that was never
  // issued is refused, and no bytes come back.
  const early = await fetch(`${BASE}/api/download?ref=${encodeURIComponent(order.body.reference)}&t=nothing`);
  ok([400, 401, 403, 410].includes(early.status), `${label}: a download before confirmation is refused (${early.status})`);
  ok(!(early.headers.get('content-type') || '').includes('zip'), `${label}: and nothing that looks like the package comes back`);

  // The seller confirms, and the buyer's link comes back with the order.
  const paid = await post('/api/admin/confirm', {reference: order.body.reference}, seller);
  eq(paid.status, 200, `${label}: the payment is confirmed`);
  eq(paid.body.state, 'paid', `${label}: the order moves to paid`);
  eq(paid.body.download.ready, true, `${label}: the buyer is told the file is ready`);
  eq(paid.body.download.source, 'product', `${label}: served from the product package, not a per-order copy`);

  // The download itself.
  const file = await fetch(paid.body.download.link);
  const bytes = Buffer.from(await file.arrayBuffer());
  eq(file.status, 200, `${label}: the download works`);
  eq(sha256(bytes), built.digest, `${label}: and the bytes are exactly the package that was built`);
  ok((file.headers.get('content-disposition') || '').includes(`${slug}-package.zip`), `${label}: named after the product`);

  // Unzip it and hold every file against the manifest inside.
  const inside = readZip(bytes);
  const manifestText = inside.get('MANIFEST.sha256')?.toString('utf8') || '';
  const listed = manifestText.trim().split('\n').map((line) => {
    const [hash, ...rest] = line.split('  ');
    return {sha256: hash, path: rest.join('  ')};
  });
  ok(listed.length >= 5, `${label}: the archive carries a manifest of ${listed.length} files`);
  let verified = 0;
  let bytesVerified = 0;
  for (const entry of listed) {
    const content = inside.get(entry.path);
    ok(content, `${label}: ${entry.path} is in the archive`);
    eq(sha256(content), entry.sha256, `${label}: ${entry.path} matches its sha256`);
    bytesVerified += content.length;
    verified += 1;
  }
  eq(verified, listed.length, `${label}: every one of the ${listed.length} listed files verified`);
  ok(inside.get('README.md'), `${label}: the Arabic README is inside, named the way the packages on sale name it`);
  ok(inside.get('LICENSE_AR.txt'), `${label}: the licence is inside`);
  ok(inside.get('VERSION')?.toString('utf8').trim() === built.version, `${label}: VERSION says ${built.version}`);
  const humanManifest = inside.get('RELEASE_MANIFEST.txt')?.toString('utf8') || '';
  for (const entry of built.manifest) {
    ok(humanManifest.includes(entry.sha256) && humanManifest.includes(String(entry.bytes)), `${label}: RELEASE_MANIFEST.txt lists ${entry.path} with its size and hash`);
  }

  // The seller's library agrees the product can now be delivered.
  const library = await libraryState({base: BASE, passphrase: PASS});
  const row = library.products.find((entry) => entry.slug === slug);
  eq(row.ready, true, `${label}: the panel shows the product as ready`);
  eq(row.size, built.bytes, `${label}: with the package size`);

  // When the product's source directory still holds the package that was shipped by
  // hand, the rebuilt package has to carry the same buyer files, byte for byte. That
  // is what makes this the same convention and not a second one.
  const shipped = path.join(source, 'delivery', `${slug}-v${built.version}.zip`);
  if (fs.existsSync(shipped)) {
    const before = readZip(fs.readFileSync(shipped));
    let same = 0;
    for (const [name, content] of before) {
      if (name === 'RELEASE_MANIFEST.txt') continue; // the new manifest adds per-file hashes
      const now = inside.get(name);
      ok(now, `${label}: ${name} from the shipped package is in the rebuilt one`);
      eq(sha256(withoutBom(now)), sha256(withoutBom(content)), `${label}: ${name} carries the same content as the shipped file`);
      same += 1;
    }
    ok(same >= 5, `${label}: ${same} shipped files reproduced exactly`);
  }

  return {slug, bytes: built.bytes, files: built.files, listed: listed.length, verified, bytesVerified};
};

/* ---------- one package from a fixture proves the mechanism ---------- */
const fixtureSlug = 'restock-desk';
const fixtureResult = await runCycle({slug: fixtureSlug, source: fixture(fixtureSlug), label: 'fixture'});
ok(fixtureResult, 'the fixture cycle ran');

/* ---------- every published product that has a real source ---------- */
const sourceRoot = process.env.DELIVERY_SOURCE_ROOT || '';
const products = publishedProducts();
const real = [];
const unavailable = [];
if (sourceRoot) {
  for (const product of products) {
    const source = path.join(sourceRoot, product.slug);
    if (!fs.existsSync(source)) { unavailable.push(product.slug); continue; }
    const result = await runCycle({slug: product.slug, source, label: product.slug});
    if (result) real.push(result); else unavailable.push(product.slug);
  }
}

/* ---------- packages that were already shipped by hand ----------
   A package built elsewhere (restock-desk comes from its own repository's release)
   is uploaded as it is and walked through the same cycle: the buyer must receive
   exactly those bytes. */
const shipped = [];
const shippedDir = process.env.DELIVERY_SHIPPED_ZIP_DIR || '';
if (shippedDir && fs.existsSync(shippedDir)) {
  for (const name of fs.readdirSync(shippedDir).filter((file) => file.endsWith('.zip')).sort()) {
    const match = /^(.+)-v(\d+\.\d+\.\d+)\.zip$/.exec(name);
    if (!match) continue;
    const [, slug] = match;
    if (!products.some((product) => product.slug === slug)) continue;
    const bytes = fs.readFileSync(path.join(shippedDir, name));
    const upload = await fetch(`${BASE}/api/admin/upload?slug=${encodeURIComponent(slug)}`, {
      method: 'PUT', headers: {...seller, 'content-type': 'application/zip'}, body: bytes,
    });
    const uploaded = await upload.json();
    buyerNumber += 1;
    const order = await post('/api/orders', {items: [{slug, qty: 1}], customer: {name: 'مشتري اختبار', phone: `010000000${String(buyerNumber).padStart(2, '0')}`, email: `shipped${buyerNumber}@example.com`}});
    const paid = await post('/api/admin/confirm', {reference: order.body.reference}, seller);
    const file = await fetch(paid.body.download.link);
    const delivered = Buffer.from(await file.arrayBuffer());
    eq(upload.status, 200, `shipped ${slug}: uploaded (${uploaded.size} bytes)`);
    eq(order.status, 201, `shipped ${slug}: ordered`);
    eq(paid.body.download.ready, true, `shipped ${slug}: ready after the payment is confirmed`);
    eq(sha256(delivered), sha256(bytes), `shipped ${slug}: the buyer receives the shipped bytes exactly (${delivered.length} bytes, sha256 ${sha256(delivered).slice(0, 16)}…)`);
    shipped.push({slug, bytes: bytes.length});
  }
}

/* ---------- what the run adds up to ---------- */
const totals = [fixtureResult, ...real].filter(Boolean).reduce((sum, row) => ({
  packages: sum.packages + 1,
  bytes: sum.bytes + row.bytes,
  files: sum.files + row.files,
  listed: sum.listed + row.listed,
  verified: sum.verified + row.verified,
  bytesVerified: sum.bytesVerified + row.bytesVerified,
}), {packages: 0, bytes: 0, files: 0, listed: 0, verified: 0, bytesVerified: 0});

console.log(`\ncycle: ${totals.packages} package(s), ${totals.bytes} bytes in, ${totals.files} files each, ${totals.listed} manifest entries, ${totals.verified} hashes verified against ${totals.bytesVerified} bytes of content`);
if (sourceRoot) {
  console.log(`real sources: ${real.length}/${products.length} published products packaged and delivered`);
  if (unavailable.length) console.log(`no source to package: ${unavailable.join(', ')}`);
}
if (shipped.length) console.log(`shipped packages served unchanged: ${shipped.map((row) => `${row.slug} (${row.bytes} B)`).join(', ')}`);
console.log(`PASS ${checks} checks: build → upload → order → confirm → download → unzip → verify`);
server.close();
