// One source for the server-delivered ownership marker. No ad script or CSP.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readText, writeText} from './text-io.mjs';

export const OWNERSHIP_META = '<meta name="google-adsense-account" content="ca-pub-5525702895427219">';
const ORIGIN = 'https://digital-execution.cc';
const markerRe = /<meta\b[^>]*\bname\s*=\s*["']google-adsense-account["'][^>]*>/gi;
const noindex = /<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*\bnoindex\b[^>]*>/i;

export function addOwnershipMeta(html) {
  if (noindex.test(html)) return html;
  const head = html.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i)?.[0];
  if (!head) throw new Error('Expected an HTML head for AdSense ownership');
  const previous = [...html.matchAll(markerRe)];
  if (previous.length === 1 && previous[0][0] === OWNERSHIP_META && head.includes(OWNERSHIP_META)) return html;
  if (previous.length) throw new Error('Unexpected or duplicate AdSense ownership marker');
  return html.replace(/<head\b[^>]*>/i, (start) => start + '\n' + OWNERSHIP_META);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes('--write');
  const sitemap = fs.readFileSync('sitemap.xml', 'utf8');
  let count = 0;
  const drift = [];
  for (const [, loc] of sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    const url = new URL(loc);
    if (url.origin !== ORIGIN || url.search || url.hash) throw new Error('Unexpected sitemap location: ' + loc);
    let target = url.pathname.slice(1);
    if (!target || target.endsWith('/')) target += 'index.html';
    const name = path.posix.normalize(target);
    if (name !== target || !name.endsWith('.html')) throw new Error('Unexpected sitemap page: ' + loc);
    const old = readText(name);
    if (noindex.test(old)) throw new Error(`Noindex page appears in sitemap: ${name}`);
    const next = addOwnershipMeta(old);
    if (old !== next) { drift.push(name); if (write) writeText(name, next); }
    count++;
  }
  if (count < 25) throw new Error('Public sitemap too short to validate ownership metadata');
  console.log(`AdSense ownership: ${count} public heads, ${drift.length} ${write ? 'updated' : 'drift'}`);
  if (!write && drift.length) { console.error(drift.join('\n')); process.exitCode = 1; }
}
