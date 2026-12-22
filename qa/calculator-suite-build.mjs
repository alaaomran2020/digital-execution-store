// Renders /tools/calculator-suite/ from the Free build the store publishes.
//
// The page and the download have to be the same calculator: a visitor who uses
// the page and a visitor who keeps the file offline must get identical maths,
// identical history and identical exports. So this generator reads the approved
// download, moves its inline style and inline script into files of their own
// (the site's CSP runs script-src 'self' and would block an inline script), and
// wraps the same body in a page with a way back to /tools/, an offline badge and
// the web app manifest.
//
// The source is the file the public links point at, and the guard fails if the
// two ever drift apart. Moving the public release to a newer build is one edit
// to PUBLIC_BUILD plus the links in index.html and tools/index.html.
//
// Run without --write to check for drift (the store QA runs it that way).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readText, writeText} from './text-io.mjs';

export const PUBLIC_BUILD = 'downloads/Calculator_Suite_Free_v1.2.0.txt';
export const PAGE_DIR = 'tools/calculator-suite';
const root = process.cwd();

const read = (file) => readText(path.join(root, file));

export function renderSuite() {
  const source = read(PUBLIC_BUILD);
  const style = source.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  const scriptStart = source.lastIndexOf('<script>');
  const scriptEnd = source.lastIndexOf('</script>');
  const script = scriptStart >= 0 && scriptEnd > scriptStart ? source.slice(scriptStart + '<script>'.length, scriptEnd) : '';
  const body = source.match(/<main>[\s\S]*?<\/main>/)?.[0];
  if (!style || !script.trim() || !body) throw new Error(`${PUBLIC_BUILD}: expected one <style>, one <script> and one <main>`);
  const version = source.match(/Calculator Suite Free (v\d+\.\d+\.\d+)/)?.[1] || '';

  const css = `${style.trimEnd()}

/* ---- page chrome: the strip above the app and the offline state ---- */

/* The download renders <output class="result"> as an inline box, so a four-line
   result is sliced by its own border and loses the top of each line. On the page
   the result is a block. The download keeps the flaw until the next approved
   build carries the same one-line rule. */
.result{display:block}
.strip{max-width:1030px;margin:auto;padding:14px 18px 0;display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;font-size:13px}
.strip a{color:#a9c6d6;text-decoration:none;border-bottom:1px solid #2c4a5c;padding-bottom:2px}
.strip a:hover,.strip a:focus-visible{color:#eff9ff;border-color:#81ecd4}
.strip .offline-state{color:#a0ffdb;background:#123c38;border-radius:30px;padding:5px 12px;font-size:12px}
.strip .offline-state[data-state="online"]{color:#bbcadb;background:#16283a}
.suite-source{margin:0;font-size:12px;color:#8fa6b8}
@media print{.strip{display:none}}
`;

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#091524">
<meta name="robots" content="noindex,follow">
<title>Calculator Suite Free ${version.replace(/^v/, '')} — حاسبة التسعير ونقطة التعادل | Digital Execution</title>
<meta name="description" content="حاسبة تسعير المنتج وحاسبة نقطة التعادل في صفحة واحدة، مجانًا وبدون تسجيل. احفظ حساباتك، وصدّرها Excel أو PDF، والنسخة بتشتغل من غير إنترنت بعد أول فتح.">
<link rel="canonical" href="https://digital-execution.cc/tools/calculator-suite/">
<link rel="manifest" href="/tools/calculator-suite/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/favicon/favicon.svg">
<link rel="stylesheet" href="/tools/calculator-suite/suite.css">
</head>
<body>
<div class="strip">
<a href="/tools/">← كل الأدوات المجانية</a>
<span class="offline-state" id="offline-state" data-state="checking">جاري تجهيز وضع عدم الاتصال…</span>
<a href="/downloads/${path.basename(PUBLIC_BUILD)}" download="Calculator_Suite_Free_${version}.html">نزّل نسخة تعمل على جهازك</a>
</div>
${body}
<p class="suite-source">النسخة المعروضة هنا هي نفس ملف التنزيل ${version} من Digital Execution. كل الحسابات بتتم على جهازك.</p>
<script src="/tools/calculator-suite/offline.js" defer></script>
<script src="/tools/calculator-suite/app.js" defer></script>
</body>
</html>
`;

  return new Map([
    [`${PAGE_DIR}/index.html`, html],
    [`${PAGE_DIR}/suite.css`, css],
    [`${PAGE_DIR}/app.js`, `// Generated from ${PUBLIC_BUILD} by qa/calculator-suite-build.mjs. Edit the download, not this file.\n${script.trim()}\n`],
  ]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes('--write');
  const changes = [];
  for (const [file, next] of renderSuite()) {
    const target = path.join(root, file);
    const current = fs.existsSync(target) ? readText(target) : null;
    if (current === next) continue;
    changes.push(file);
    if (write) {
      fs.mkdirSync(path.dirname(target), {recursive: true});
      writeText(target, next);
    }
  }
  console.log(`${write ? 'Rendered' : 'Calculator Suite drift'}: ${changes.length} files${changes.length ? '\n' + changes.join('\n') : ''}`);
  if (!write && changes.length) process.exitCode = 1;
}
