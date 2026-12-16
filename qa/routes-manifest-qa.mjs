// The Pages routing manifest, checked against the functions that actually exist.
//
// Why this file exists: on Cloudflare Pages, once a `functions/` directory is
// present, every request invokes a Function unless a `_routes.json` narrows it.
// That would bill static pages, images and CSS against the Workers request quota
// and throw away the "static assets are free and unlimited" part of the plan.
// `_routes.json` fixes that by naming the only paths that may invoke a Function.
//
// The risk of narrowing is the opposite one: a route outside the pattern stops
// working, silently, in production only. This test makes that impossible to miss.
// It walks `functions/` and fails if any route is not covered by the manifest, and
// it fails if any static file in the repo would match the pattern (which would
// mean a page load invokes a Function again).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

/* ---------- the manifest ---------- */
const manifestPath = path.join(root, '_routes.json');
ok(fs.existsSync(manifestPath), '_routes.json exists at the project root (the build output directory)');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

eq(manifest.version, 1, 'the manifest is schema version 1');
ok(Array.isArray(manifest.include) && manifest.include.length > 0, 'include is a non-empty array');
ok(Array.isArray(manifest.exclude), 'exclude is an array');
ok(manifest.include.length <= 100, `include has ${manifest.include.length} rules (the platform limit is 100)`);
ok(manifest.exclude.length <= 100, `exclude has ${manifest.exclude.length} rules (the platform limit is 100)`);
for (const pattern of [...manifest.include, ...manifest.exclude]) {
  ok(pattern.startsWith('/'), `every pattern starts with a slash: ${pattern}`);
}

/* A pattern's `*` matches any number of path segments, as Pages documents it. */
const toRegExp = (pattern) => new RegExp('^' + pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
const included = manifest.include.map(toRegExp);
const excluded = manifest.exclude.map(toRegExp);
const invokesFunction = (route) => included.some((re) => re.test(route)) && !excluded.some((re) => re.test(route));

/* ---------- every route the code actually serves ---------- */
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const functionsDir = path.join(root, 'functions');
ok(fs.existsSync(functionsDir), 'functions/ exists');

const routeFiles = walk(functionsDir)
  .map((file) => path.relative(root, file).split(path.sep).join('/'))
  // Files and folders whose name starts with an underscore are not routes:
  // `_middleware.js` runs in front of its folder, `_lib.js`/`_auth.js`/`_link.js`
  // are imported helpers. Pages does not expose any of them as a URL.
  .filter((file) => file.endsWith('.js'))
  .filter((file) => !file.split('/').slice(1, -1).some((segment) => segment.startsWith('_')))
  .filter((file) => !path.basename(file).startsWith('_'));

const toRoute = (file) => {
  const relative = file.slice('functions'.length).replace(/\.js$/, '');
  if (relative.endsWith('/index')) return relative.slice(0, -'/index'.length) || '/';
  return relative;
};

const routes = routeFiles.map(toRoute).sort();
ok(routes.length >= 19, `found ${routes.length} route files under functions/`);

for (const route of routes) {
  ok(invokesFunction(route), `the manifest routes ${route} to a Function`);
}

/* A route added outside the pattern is the failure this test exists to catch. */
const uncovered = routes.filter((route) => !invokesFunction(route));
eq(uncovered, [], 'no route is left outside the manifest');

/* ---------- static files must never invoke a Function ---------- */
/* Three kinds of path are out of scope here, and each one is deliberate:

   - functions/ is code, not a static asset;
   - the control files (_headers, _redirects, _routes.json, CNAME) are read by the
     platform, not requested by a browser;
   - the HTML pages are routed on purpose. The only way to answer a request on
     www.digital-execution.cc with a 301 is a Function that reads the Host header
     (Pages has no host-level rule in _redirects), so every page view costs
     exactly one invocation — the middleware — and nothing else.

   Everything else in the repo — images, fonts, CSS, JS modules, JSON data, the
   QA scripts, the evidence folder — must be served as a plain static asset. A
   page that pulls eighteen assets must not cost eighteen invocations. */
const SKIP = new Set(['functions', '.git', 'node_modules', '.github']);
const CONTROL_FILES = new Set(['/_routes.json', '/_headers', '/_redirects', '/CNAME']);
const isPage = (file) => file.endsWith('.html');
const staticFiles = walk(root)
  .map((file) => '/' + path.relative(root, file).split(path.sep).join('/'))
  .filter((file) => !SKIP.has(file.split('/')[1]))
  .filter((file) => !CONTROL_FILES.has(file));

const assets = staticFiles.filter((file) => !isPage(file));
const assetMatches = assets.filter(invokesFunction);
eq(assetMatches, [], 'no static asset matches the include pattern (a page load must not invoke a Function for CSS, JS, images, fonts or data)');
ok(assets.length > 200, `${assets.length} static assets are checked, all of them served without a Function`);

const pages = staticFiles.filter(isPage);
ok(pages.length > 50, `${pages.length} HTML pages are routed so the www → apex 301 covers them`);
eq(pages.filter((file) => !invokesFunction(file)), [], 'every HTML page is routed through the middleware');

/* The shapes a real page view pulls, named so a broken rule cannot pass quietly. */
for (const asset of ['/assets/commerce/commerce.js', '/assets/commerce/pages/order.js', '/styles.css', '/brand.css', '/data/products.json', '/assets/fonts/ibm-plex-sans-arabic-latin-600-normal.woff2', '/assets/opt/restock-desk-card.webp', '/sitemap.xml', '/robots.txt']) {
  ok(!invokesFunction(asset), `${asset} is served as a static asset`);
}
/* One page view, one invocation: the page itself, and none of its assets. */
for (const page of ['/', '/products/', '/products/restock-desk/', '/cart/', '/order/', '/account/', '/admin/', '/delivery/']) {
  ok(invokesFunction(page), `${page} reaches the middleware (one invocation per page view)`);
}

/* ---------- the two routes the site depends on most ---------- */
for (const route of ['/api/orders', '/api/download', '/api/stats', '/api/admin/summary', '/api/auth/login']) {
  ok(invokesFunction(route), `${route} still reaches its Function`);
}

console.log(`PASS ${checks} routing-manifest checks: ${routes.length} routes all covered, ${assets.length} static assets and none of them invokes a Function, ${pages.length} pages routed through the middleware for the www redirect, manifest is version 1 with ${manifest.include.length} include and ${manifest.exclude.length} exclude rules`);
