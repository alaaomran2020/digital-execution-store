/* Where each request goes once this Worker owns the apex host.
 *
 * The regression this locks down: the Worker used to send every /api/* request
 * to the Durable Object, which answers 404 for the paths it does not implement.
 * /api/auth/me is the storefront's own backend probe, so that 404 hid the cart
 * checkout and the whole seller panel on the live domain. Only /api/health and
 * /api/catalog belong to the DO; the store's commerce API is the Pages Functions
 * behind the same host and must fall through to the origin.
 */
import test from "node:test";
import assert from "node:assert";
import worker from "../src/worker.js";

const seen = [];
const doStub = {
  idFromName: (name) => name,
  get: () => ({
    fetch: async (req) => {
      seen.push("do " + new URL(req.url).pathname);
      return new Response(JSON.stringify({ok: true, from: "do"}), {status: 200, headers: {"content-type": "application/json"}});
    },
  }),
};
const env = {PLATFORM: doStub, DO_NAME: "main"};

globalThis.fetch = async (req) => {
  const url = new URL(req.url);
  seen.push("origin " + url.pathname);
  return new Response("origin", {status: 200});
};

const hit = async (path, method = "GET") => {
  seen.length = 0;
  const response = await worker.fetch(new Request("https://digital-execution.cc" + path, {method}), env);
  const body = await response.text();
  return {route: seen[0] || "worker", status: response.status, body, headers: response.headers};
};

test("the storefront's backend probe reaches the Pages Functions", async () => {
  const r = await hit("/api/auth/me");
  assert.equal(r.route, "origin /api/auth/me");
});

test("guest orders, the seller API and the download route reach the Pages Functions", async () => {
  for (const [path, method] of [
    ["/api/orders", "POST"],
    ["/api/admin/orders", "GET"],
    ["/api/admin/confirm", "POST"],
    ["/api/admin/cancel", "POST"],
    ["/api/admin/delivery", "GET"],
    ["/api/download?ref=DE-1&t=x", "GET"],
    ["/api/track", "POST"],
    ["/api/auth/me", "GET"],
  ]) {
    const r = await hit(path, method);
    assert.equal(r.route, "origin " + path.split("?")[0], path);
  }
});

test("the routes the Worker owns still answer from the Durable Object", async () => {
  assert.equal((await hit("/api/health")).route, "do /api/health");
  assert.equal((await hit("/api/catalog")).route, "do /api/catalog");
  assert.equal((await hit("/api/catalog?q=restock")).route, "do /api/catalog");
  /* the home page's own cart dialog prices through the DO */
  assert.equal((await hit("/api/cart/price", "POST")).route, "do /api/cart/price");
  assert.equal((await hit("/api/me")).route, "do /api/me");
});

test("the store's own delivery page reaches the static site, the DO token page still works", async () => {
  const storePage = await hit("/delivery/");
  assert.equal(storePage.route, "origin /delivery/");
  const storeLink = await hit("/delivery/?ref=DE-1&t=x");
  assert.equal(storeLink.route, "origin /delivery/");
  const tokenPage = await hit("/delivery/abc123");
  assert.equal(tokenPage.route, "worker");
  assert.match(tokenPage.body, /استلام منتجك/);
});

test("pages and the Worker's own home page are untouched", async () => {
  assert.equal((await hit("/products/restock-desk/")).route, "origin /products/restock-desk/");
  assert.equal((await hit("/cart/")).route, "origin /cart/");
  const home = await hit("/");
  assert.equal(home.route, "worker");
  assert.match(home.body, /Digital Execution/);
});

test("the DO's own delivery, download, resource and admin paths stay on the DO", async () => {
  /* The DO delivery page at /delivery/<token> calls /api/delivery/<token> itself and
     its buttons call /api/download/<id>?t=...; no Pages Function answers either, so
     sending them to the origin would 404 a page this Worker still serves. */
  for (const path of [
    "/api/delivery/tok123",
    "/api/download/restock-desk?t=x",
    "/api/resource/inventory-checklist",
    "/api/admin",
    "/api/admin/delivery/reissue",
    "/api/admin/delivery/revoke",
  ]) {
    assert.equal((await hit(path)).route, "do " + path.split("?")[0], path);
  }
  /* the store's own download endpoint is the bare path and belongs to Pages */
  assert.equal((await hit("/api/download?ref=DE-1&t=x")).route, "origin /api/download");
});
