// Local stand-in for Cloudflare Pages: serves the static site from the repo root
// and mounts the real Functions handlers under /api/*. Used by qa/commerce-e2e-qa.mjs
// and for browser checks before deploying. Not part of the published site.
//
//   node qa/commerce-dev-server.mjs --port 4173
//
// It keeps orders in memory (a Map standing in for KV) and serves a placeholder
// file for every order reference (standing in for R2). The handlers themselves
// are the same files Cloudflare runs.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---------- response headers from _headers ----------
   The same file Cloudflare Pages reads for the static site. The dev server applies
   it too, so a browser check here runs under the real Content-Security-Policy
   instead of a relaxed local one. Rules are merged in file order; later wins. */
const headerRules = (() => {
  const file = path.join(root, '_headers');
  if (!fs.existsSync(file)) return [];
  const rules = [];
  for (const rawLine of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { rules.push({pattern: line.trim(), headers: {}}); continue; }
    const [name, ...rest] = line.trim().split(':');
    if (!name || !rest.length || !rules.length) continue;
    rules[rules.length - 1].headers[name.trim().toLowerCase()] = rest.join(':').trim();
  }
  return rules;
})();
const patternToRegExp = (pattern) => new RegExp('^' + pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
const headersFor = (pathname) => {
  const out = {};
  for (const rule of headerRules) if (patternToRegExp(rule.pattern).test(pathname)) Object.assign(out, rule.headers);
  return out;
};

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8', '.pdf': 'application/pdf', '.woff2': 'font/woff2',
};

export function memoryKV() {
  const store = new Map();
  // KV keeps up to 1024 bytes of metadata beside a key; the order index lives there,
  // so the stand-in has to keep it too or a test would pass on a shape the real
  // store cannot serve.
  const meta = new Map();
  const puts = [];   // every write, so a suite can count what an action costs
  return {
    store,
    meta,
    puts,
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value, options = {}) {
      puts.push({key, options});
      store.set(key, value);
      if (options && options.metadata) meta.set(key, options.metadata);
      else meta.delete(key);
    },
    async delete(key) { store.delete(key); meta.delete(key); },
    async list({prefix = '', limit = 1000, cursor} = {}) {
      const names = [...store.keys()].filter((key) => key.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) || 0 : 0;
      const page = names.slice(start, start + Math.min(limit, 1000));
      const next = start + page.length;
      return {
        keys: page.map((name) => ({name, metadata: meta.get(name)})),
        list_complete: next >= names.length,
        cursor: String(next),
      };
    },
  };
}

export function memoryBucket() {
  const store = new Map();
  return {
    store,
    async put(key, body, options = {}) {
      const bytes = Buffer.from(await new Response(body).arrayBuffer());
      store.set(key, {body: bytes, contentType: options?.httpMetadata?.contentType || 'application/zip', uploaded: new Date()});
      return {key};
    },
    async head(key) {
      const file = store.get(key);
      return file ? {key, size: file.body.length, uploaded: file.uploaded} : null;
    },
    async get(key) {
      const file = store.get(key);
      if (!file) return null;
      return {body: file.body, httpMetadata: {contentType: file.contentType}};
    },
  };
}

export function createServer(env = {}) {
  const fullEnv = {
    ORDERS: memoryKV(),
    ASSETS: {fetch: async (request) => serveStatic(new URL(request.url).pathname)},
    SELLER_PASSPHRASE: env.SELLER_PASSPHRASE ?? 'local-seller-pass',
    // The account routes are opt-in on a real deployment; the harness opens them so
    // the account code keeps its coverage. qa/accounts-closed-qa.mjs checks the
    // default a deployment actually gets.
    ACCOUNTS_OPEN: env.ACCOUNTS_OPEN ?? '1',
    DOWNLOAD_SECRET: env.DOWNLOAD_SECRET ?? 'local-download-secret',
    FILES: memoryBucket(),
    ...env,
  };

  const handlers = {};
  const load = async (name) => (handlers[name] ??= await import(pathToFileURL(path.join(root, 'functions/api', name)).href));

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      return await staticFile(req, res, url);
    } catch (error) {
      res.writeHead(500, {'content-type': 'application/json; charset=utf-8'});
      res.end(JSON.stringify({error: String(error && error.message || error)}));
    }
  });

  async function api(req, res, url) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(url.toString(), {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const route = {
      '/api/orders': ['orders.js', {GET: 'onRequestGet', POST: 'onRequestPost'}],
      '/api/admin/orders': ['admin/orders.js', {GET: 'onRequestGet'}],
      '/api/admin/confirm': ['admin/confirm.js', {POST: 'onRequestPost'}],
      '/api/admin/cancel': ['admin/cancel.js', {POST: 'onRequestPost'}],
      '/api/admin/events': ['admin/events.js', {GET: 'onRequestGet'}],
      '/api/admin/delivery': ['admin/delivery.js', {POST: 'onRequestPost', DELETE: 'onRequestDelete'}],
      '/api/admin/upload': ['admin/upload.js', {PUT: 'onRequestPut', GET: 'onRequestGet'}],
      '/api/admin/library': ['admin/library.js', {GET: 'onRequestGet'}],
      '/api/stats': ['stats.js', {GET: 'onRequestGet'}],
      '/api/track': ['track.js', {GET: 'onRequestGet', POST: 'onRequestPost'}],
      '/api/admin/metrics': ['admin/metrics.js', {GET: 'onRequestGet'}],
      '/api/admin/costs': ['admin/costs.js', {GET: 'onRequestGet', PUT: 'onRequestPut'}],
      '/api/auth/register': ['auth/register.js', {POST: 'onRequestPost'}],
      '/api/auth/login': ['auth/login.js', {POST: 'onRequestPost'}],
      '/api/auth/logout': ['auth/logout.js', {POST: 'onRequestPost'}],
      '/api/auth/me': ['auth/me.js', {GET: 'onRequestGet'}],
      '/api/auth/reset-request': ['auth/reset-request.js', {POST: 'onRequestPost'}],
      '/api/auth/reset-complete': ['auth/reset-complete.js', {POST: 'onRequestPost'}],
      '/api/admin/resets': ['admin/resets.js', {POST: 'onRequestPost', GET: 'onRequestGet'}],
      '/api/admin/summary': ['admin/summary.js', {GET: 'onRequestGet'}],
      '/api/admin/products': ['admin/products.js', {GET: 'onRequestGet', PUT: 'onRequestPut'}],
      '/api/admin/customers': ['admin/customers.js', {GET: 'onRequestGet'}],
      '/api/admin/export': ['admin/export.js', {GET: 'onRequestGet'}],
      '/api/download': ['download.js', {GET: 'onRequestGet'}],
    }[url.pathname];
    if (!route) return json(res, {error: 'not found'}, 404);
    const [file, methods] = route;
    const handlerName = methods[req.method];
    if (!handlerName) return json(res, {error: 'method not allowed'}, 405);
    const module = await load(file);
    const middleware = await load('_middleware.js');
    const deferred = [];
    const context = {request, env: fullEnv, params: {}, waitUntil: (promise) => deferred.push(promise)};
    context.next = () => module[handlerName](context);
    const response = await middleware.onRequest(context);
    if (deferred.length) await Promise.all(deferred.map((promise) => Promise.resolve(promise).catch(() => {})));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }

  async function staticFile(req, res, url) {
    const response = await serveStatic(url.pathname);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }

  async function serveStatic(pathname) {
    let target = decodeURIComponent(pathname);
    if (target.endsWith('/')) target += 'index.html';
    const file = path.join(root, target);
    const extra = headersFor(pathname);
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      const notFound = path.join(root, '404.html');
      return new Response(fs.existsSync(notFound) ? fs.readFileSync(notFound) : 'not found', {status: 404, headers: {'content-type': 'text/html; charset=utf-8', ...extra}});
    }
    return new Response(fs.readFileSync(file), {status: 200, headers: {'content-type': TYPES[path.extname(file)] || 'application/octet-stream', ...extra}});
  }

  return {server, env: fullEnv};
}

function json(res, body, status) {
  res.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  res.end(JSON.stringify(body));
}

if (process.argv[1] && process.argv[1].endsWith('commerce-dev-server.mjs')) {
  const portArg = process.argv.indexOf('--port');
  const port = portArg > -1 ? Number(process.argv[portArg + 1]) : 4173;
  const {server} = createServer({SELLER_PASSPHRASE: process.env.SELLER_PASSPHRASE || 'local-seller-pass'});
  server.listen(port, () => console.log(`dev server on http://127.0.0.1:${port} (seller passphrase: ${process.env.SELLER_PASSPHRASE || 'local-seller-pass'})`));
}
