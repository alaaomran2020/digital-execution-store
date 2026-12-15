// Build the file a buyer receives for one product, in the shape the store already
// sells, and report which published products still cannot be delivered.
//
// The store's delivery flow is fixed and this tool does not add a second one:
//   - a package is a ZIP uploaded once per product to the key
//     products/<slug>/package.zip  (functions/api/_lib.js, productFileKey)
//   - every order of that product is then served that file by /api/download
//   - the upload path is the existing seller endpoint
//     PUT /api/admin/upload?slug=<slug>  (functions/api/admin/upload.js)
//
// What it adds is the packaging step that was being done by hand, in the layout the
// already-delivered products use (freelancer-business-os, social-seller-ecommerce-os,
// restock-desk): the product's own files at the ZIP root, plus VERSION, a per-file
// checksum manifest, an Arabic README and the Arabic licence.
//
// Usage
//   node qa/delivery-package.mjs --check [--source-root DIR] [--base URL]
//   node qa/delivery-package.mjs --slug SLUG --source DIR [--out DIR] [--upload --base URL]
//
// Nothing is invented: a product with no source directory is refused by name, and a
// source directory that has no product file, no Arabic README or no licence is
// refused with the exact missing piece. There is no fallback that ships a package
// built from the catalogue text.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---------- a ZIP writer and reader, no dependencies ----------
   Node ships deflate and hashes but no ZIP container, and the store has no
   package.json by design (AGENTS.md: this is a static site). Entries are written
   with a fixed timestamp so the same source always produces the same bytes, which
   is what makes a published SHA-256 worth anything. */
const FIXED_TIME = 0;      // 00:00:00
const FIXED_DATE = 0x2821; // 2026-01-01 in MS-DOS date form

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();
const crc32 = (buffer) => {
  let c = -1;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

export function writeZip(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const entry of [...entries].sort((a, b) => a.path.localeCompare(b.path))) {
    const name = Buffer.from(entry.path, 'utf8');
    const raw = Buffer.isBuffer(entry.bytes) ? entry.bytes : Buffer.from(entry.bytes);
    const deflated = zlib.deflateRawSync(raw, {level: 9});
    const useDeflate = deflated.length < raw.length;
    const body = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(FIXED_TIME, 10);
    local.writeUInt16LE(FIXED_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, body);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0, 8);
    dir.writeUInt16LE(method, 10);
    dir.writeUInt16LE(FIXED_TIME, 12);
    dir.writeUInt16LE(FIXED_DATE, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(body.length, 20);
    dir.writeUInt32LE(raw.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt16LE(0, 30);
    dir.writeUInt16LE(0, 32);
    dir.writeUInt16LE(0, 34);
    dir.writeUInt16LE(0, 36);
    dir.writeUInt32LE(0, 38);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);

    offset += local.length + name.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, directory, end]);
}

export function readZip(buffer) {
  const endAt = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (endAt < 0) throw new Error('not a zip archive: no end-of-central-directory record');
  const count = buffer.readUInt16LE(endAt + 10);
  let at = buffer.readUInt32LE(endAt + 16);
  const files = new Map();
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('not a zip archive: bad central directory');
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const localAt = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const localNameLength = buffer.readUInt16LE(localAt + 26);
    const localExtraLength = buffer.readUInt16LE(localAt + 28);
    const dataAt = localAt + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataAt, dataAt + size);
    files.set(name, method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw));
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

/* ---------- what a package must contain ----------
   The product's own files, an Arabic README, the Arabic licence, VERSION and a
   manifest. Anything missing is named; nothing is generated from the catalogue. */
const REQUIRED = {
  product: ['index.html', 'app/index.html', 'core.js', 'workbook.xlsx'],
  readme: ['README.md', 'README_AR.md', 'دليل-الاستخدام.md'],
  licence: ['LICENSE_AR.txt', 'LICENSE.txt'],
};

/* A product source directory is the seller's copy: it holds the app, its docs and
   the release tooling. Only the buyer-facing part goes into the package, laid out
   the way the packages already on sale are laid out — the app as index.html at the
   root, the Arabic README beside it, the licence, and the docs. */
const SELLER_ONLY = [/^delivery\//, /^release\.json$/, /^regression\.cjs$/, /^\./, /^node_modules\//, /^tests?\//];
const buyerFiles = (source) => {
  const all = walk(source).filter((file) => !SELLER_ONLY.some((pattern) => pattern.test(file.path)));
  const appAtRoot = all.some((file) => file.path === 'app/index.html');
  return all
    // The seller's product directory also carries a landing page at index.html.
    // When the real app lives in app/, that landing page is not what the buyer gets.
    .filter((file) => !(appAtRoot && file.path === 'index.html'))
    .map((file) => (appAtRoot && file.path === 'app/index.html' ? {...file, path: 'index.html'} : file));
};

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

export const walk = (dir, base = dir, out = []) => {
  for (const name of fs.readdirSync(dir).sort()) {
    if (name === '.git' || name === 'node_modules') continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, base, out);
    else out.push({path: path.relative(base, full).split(path.sep).join('/'), bytes: fs.readFileSync(full)});
  }
  return out;
};

const findOne = (files, names) => files.find((file) => names.includes(file.path));

/* ---------- the catalogue ---------- */
export const catalogue = () => JSON.parse(fs.readFileSync(path.join(root, 'data/products.json'), 'utf8'));
export const publishedProducts = () => catalogue().filter((product) => product.status === 'published');

/* ---------- build one package ---------- */
export function buildPackage({slug, source, version, licence, out, date}) {
  const product = catalogue().find((row) => row.slug === slug);
  if (!product) return {error: `unknown product: ${slug}`};
  if (product.status !== 'published') return {error: `${slug} is ${product.status}, not published: refusing to package a product the store does not sell`};
  if (!source || !fs.existsSync(source)) return {error: `no source directory for ${slug} (looked for ${source || '(none given)'})`};

  const files = buyerFiles(source);
  if (!files.length) return {error: `source directory for ${slug} is empty`};
  const productFile = findOne(files, REQUIRED.product);
  const readme = findOne(files, REQUIRED.readme);
  const licenceFile = licence ? {path: path.basename(licence), bytes: fs.readFileSync(licence)} : findOne(files, REQUIRED.licence);
  const missing = [];
  if (!productFile) missing.push(`the product itself (one of ${REQUIRED.product.join(', ')})`);
  if (!readme) missing.push(`an Arabic README (one of ${REQUIRED.readme.join(', ')})`);
  if (!licenceFile) missing.push(`the licence (one of ${REQUIRED.licence.join(', ')})`);
  if (missing.length) return {error: `source for ${slug} is missing ${missing.join('; ')}`};

  const resolvedVersion = String(version || product.version || '').trim();
  if (!/^\d+\.\d+\.\d+$/.test(resolvedVersion)) return {error: `bad version for ${slug}: ${resolvedVersion}`};

  // The buyer-facing files keep the names the packages already on sale use: the
  // Arabic README is README.md, the licence is LICENSE_AR.txt.
  const entries = files.map((file) => ({...file}));
  entries.push({path: 'VERSION', bytes: `${resolvedVersion}\n`});
  if (!entries.some((file) => file.path === 'LICENSE_AR.txt')) entries.push({path: 'LICENSE_AR.txt', bytes: licenceFile.bytes});

  const manifest = entries
    .map((file) => ({path: file.path, bytes: file.bytes.length, sha256: sha256(file.bytes)}))
    .sort((a, b) => a.path.localeCompare(b.path));

  const releaseManifest = [
    'Digital Execution — Commercial Release Manifest',
    `Product: ${slug}`,
    `Name: ${product.name}`,
    `Version: ${resolvedVersion}`,
    `Release Date: ${date}`,
    'Status: Commercial Package Ready',
    'Delivery: self-contained offline package',
    `Licence: ${product.license_type} — resale ${product.resell_allowed ? 'allowed' : 'not allowed'}`,
    '',
    `Files: ${manifest.length + 2}`,
    'Path | Bytes | SHA-256',
    ...manifest.map((file) => `${file.path} | ${file.bytes} | ${file.sha256}`),
    'RELEASE_MANIFEST.txt | (this file) | (listed in MANIFEST.sha256)',
    'MANIFEST.sha256 | (generated) | (lists every other file)',
    '',
    'The SHA-256 of the archive itself is published beside it in SHA256.txt,',
    'because a file cannot contain its own checksum.',
  ].join('\n') + '\n';
  entries.push({path: 'RELEASE_MANIFEST.txt', bytes: releaseManifest});

  // sha256sum -c compatible, and the same list in the buyer-readable manifest.
  const sums = [...manifest, {path: 'RELEASE_MANIFEST.txt', bytes: Buffer.byteLength(releaseManifest), sha256: sha256(releaseManifest)}]
    .map((file) => `${file.sha256}  ${file.path}`)
    .join('\n') + '\n';
  entries.push({path: 'MANIFEST.sha256', bytes: sums});

  const zip = writeZip(entries);
  const outDir = out || fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'de-delivery-'));
  fs.mkdirSync(outDir, {recursive: true});
  const name = `${slug}-v${resolvedVersion}.zip`;
  const zipPath = path.join(outDir, name);
  fs.writeFileSync(zipPath, zip);
  const digest = sha256(zip);
  fs.writeFileSync(path.join(outDir, 'SHA256.txt'), `${digest}  ${name}\n`);

  return {
    slug, name, path: zipPath, version: resolvedVersion, digest,
    bytes: zip.length,
    files: entries.length,
    manifest,
    readme: readme.path,
    licence: licenceFile.path,
    productFile: productFile.path,
    outDir,
  };
}

/* ---------- which published products can be delivered ---------- */
export async function libraryState({base, passphrase}) {
  if (!base) return null;
  const response = await fetch(`${base.replace(/\/$/, '')}/api/admin/library`, {
    headers: passphrase ? {'x-seller-passphrase': passphrase} : {},
  });
  if (!response.ok) return {error: `library answered ${response.status}`};
  return response.json();
}

export function report(rows) {
  const width = Math.max(...rows.map((row) => row.slug.length));
  for (const row of rows) {
    const ready = row.package === null ? 'unknown' : row.package ? `ready ${row.size ?? '?'} B` : 'MISSING';
    console.log(`${row.slug.padEnd(width)}  v${String(row.version).padEnd(8)}  source: ${row.source ? 'yes' : 'no '}  package: ${ready}`);
  }
  const missing = rows.filter((row) => row.package === false);
  const ready = rows.filter((row) => row.package === true);
  const unknown = rows.filter((row) => row.package === null);
  const withoutSource = rows.filter((row) => !row.source);
  if (unknown.length === rows.length) {
    console.log(`\n${rows.length} published products, ${rows.length - withoutSource.length} with a source directory to package, ${withoutSource.length} without. The store was not read (no --base), so nothing is claimed about what is uploaded.`);
  } else {
    console.log(`\n${rows.length} published products, ${ready.length} with a package in the store, ${missing.length} without`);
  }
  return missing;
}

/* ---------- CLI ---------- */
const argv = process.argv.slice(2);
const flag = (name) => {
  const at = argv.indexOf(`--${name}`);
  return at < 0 ? null : (argv[at + 1] && !argv[at + 1].startsWith('--') ? argv[at + 1] : true);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const passphrase = process.env.SELLER_PASSPHRASE || '';
  const base = flag('base') || process.env.DELIVERY_BASE || '';
  const sourceRoot = flag('source-root') || process.env.DELIVERY_SOURCE_ROOT || '';

  if (flag('check')) {
    const products = publishedProducts();
    let store = null;
    if (base) {
      store = await libraryState({base, passphrase});
      if (store?.error) { console.error(`could not read the store library: ${store.error}`); process.exit(2); }
    }
    const rows = products.map((product) => {
      const source = sourceRoot ? path.join(sourceRoot, product.slug) : '';
      const row = store?.products?.find((entry) => entry.slug === product.slug);
      return {
        slug: product.slug,
        version: product.version,
        source: Boolean(source && fs.existsSync(source)),
        package: store ? Boolean(row?.ready) : null,
        size: row?.size ?? null,
      };
    });
    const missing = report(rows);
    if (missing.length) {
      console.error('\nThese products are on sale and cannot be fulfilled until a package is uploaded:');
      for (const row of missing) console.error(`  - ${row.slug} (v${row.version})`);
      process.exit(1);
    }
    process.exit(0);
  }

  const slug = flag('slug');
  if (!slug) {
    console.error('usage: node qa/delivery-package.mjs --check [--source-root DIR] [--base URL]\n' +
      '       node qa/delivery-package.mjs --slug SLUG --source DIR [--out DIR] [--upload --base URL]');
    process.exit(2);
  }
  const built = buildPackage({
    slug,
    source: flag('source'),
    version: flag('version'),
    licence: flag('licence'),
    out: flag('out'),
    date: flag('date') || new Date().toISOString().slice(0, 10),
  });
  if (built.error) { console.error(built.error); process.exit(1); }
  console.log(`built ${built.name}: ${built.bytes} bytes, ${built.files} files, sha256 ${built.digest}`);
  console.log(`manifest lists ${built.manifest.length} files with sizes and sha256`);
  console.log(`written to ${built.path}`);

  if (flag('upload')) {
    if (!base) { console.error('--upload needs --base (or DELIVERY_BASE)'); process.exit(2); }
    if (!passphrase) { console.error('--upload needs SELLER_PASSPHRASE in the environment'); process.exit(2); }
    const response = await fetch(`${base.replace(/\/$/, '')}/api/admin/upload?slug=${encodeURIComponent(slug)}`, {
      method: 'PUT',
      headers: {'x-seller-passphrase': passphrase, 'content-type': 'application/zip'},
      body: fs.readFileSync(built.path),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { console.error(`upload failed: ${response.status} ${JSON.stringify(body)}`); process.exit(1); }
    console.log(`uploaded to ${body.key} (${body.size} bytes, ready: ${body.ready})`);
  }
}
