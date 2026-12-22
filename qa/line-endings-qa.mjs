// The registry drift checks must pass on a tree that a Windows checkout handed
// back with CRLF line endings.
//
// This is the regression test for the failure the owner hit on his own machine:
// store-qa.mjs stopped on "products/index.html: registry data differs" although
// nothing had changed, because the generators write "\n" and autocrlf writes
// "\r\n". The test builds a throwaway copy of the repository with every text file
// converted to CRLF and runs the three byte-for-byte checks inside it. They have
// to report zero drift. Nothing is written to the working tree.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const root = process.cwd();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'de-crlf-'));
const TEXT = /\.(html|css|js|mjs|json|xml|txt|md|yml|yaml|svg|csv|py)$/i;
const SKIP = new Set(['.git', 'node_modules', 'artifacts']);

fs.cpSync(root, temp, {
  recursive: true,
  filter: (source) => {
    const relative = path.relative(root, source);
    if (!relative) return true;
    return !SKIP.has(relative.split(path.sep)[0]);
  },
});

let converted = 0;
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    if (!TEXT.test(entry.name)) continue;
    const text = fs.readFileSync(full, 'utf8');
    const crlf = text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
    if (crlf !== text) { fs.writeFileSync(full, crlf); converted++; }
  }
};
walk(temp);
assert.ok(converted > 50, `expected a full tree to convert, converted ${converted}`);

const checks = [
  ['qa/storefront-build.mjs', 'storefront renderer'],
  ['qa/sync-storefront.mjs', 'registry sync'],
  ['qa/adsense-ownership-meta.mjs', 'AdSense ownership metadata'],
];
const failures = [];
for (const [script, label] of checks) {
  const run = spawnSync(process.execPath, [script], {cwd: temp, encoding: 'utf8'});
  const output = `${run.stdout || ''}${run.stderr || ''}`.trim().split('\n').filter(Boolean);
  const summary = output.at(-1) || '';
  const clean = /: 0 (?:files|drift|updated)/.test(summary) || /, 0 drift$/.test(summary);
  if ((run.status ?? 1) !== 0 || !clean) {
    failures.push(`${label} (${script}) did not stay clean on a CRLF tree:\n${output.slice(-8).join('\n')}`);
  } else {
    console.log(`PASS ${label}: no drift on a CRLF tree (${summary})`);
  }
}
fs.rmSync(temp, {recursive: true, force: true});
assert.equal(failures.length, 0, failures.join('\n\n'));
console.log(`PASS line endings: ${converted} files converted to CRLF, ${checks.length} drift checks stayed clean`);
