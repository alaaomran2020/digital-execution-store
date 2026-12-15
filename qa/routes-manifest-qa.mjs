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
/* Only the functions directory itself is out of scope: it is code, not a static
   asset. Everything else in the repo is served as a file, so everything else is
   checked, including qa/, dist/ and the test evidence. */
const SKIP = new Set(['functions', '.git', 'node_modules']);
const staticFiles = walk(root)
  .map((file) => '/' + path.relative(root, file).split(path.sep).join('/'))
  .filter((file) => !SKIP.has(file.split('/')[1]))
  .filter((file) => file !== '/_routes.json');

const staticMatches = staticFiles.filter(invokesFunction);
eq(staticMatches, [], 'no static file matches the include pattern (a page load must not invoke a Function)');

/* ---------- the two routes the site depends on most ---------- */
for (const route of ['/api/orders', '/api/download', '/api/stats', '/api/admin/summary', '/api/auth/login']) {
  ok(invokesFunction(route), `${route} still reaches its Function`);
}

console.log(`PASS ${checks} routing-manifest checks: ${routes.length} routes all covered, no static file invokes a Function, manifest is version 1 with ${manifest.include.length} include and ${manifest.exclude.length} exclude rules`);
