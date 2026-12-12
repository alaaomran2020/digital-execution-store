// Guard: a product marked "paused" must carry a short, neutral, public reason,
// must keep its route, and must never be offered on a displayed page.
//
// The owner asked on 2026-12-11 to stop anything with a defect or a flaw
// temporarily. The reason shown in the registry stays neutral on purpose: it
// carries no diagnosis, no internal detail and no numbers.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const errors = [];
const warnings = [];
const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const INTERNAL = /repo|zip|bundle|price|defect|missing|source|private|internal|conflict/i;
const NEUTRAL = ["Temporarily unavailable", "Under maintenance", "Pending further review", "Not currently offered"];

let products;
try {
  products = JSON.parse(read("data/products.json"));
} catch (error) {
  console.error("paused-products-qa: data/products.json is invalid: " + error.message);
  process.exit(1);
}

const paused = products.filter((product) => product.status === "paused");
if (paused.length === 0) fail("no paused product found; this guard exists for the paused set");

for (const product of paused) {
  const reason = product.status_reason;
  if (typeof reason !== "string" || reason.trim() === "") {
    fail(product.slug + ": paused without status_reason");
    continue;
  }
  if (reason.length < 10 || reason.length > 40) {
    fail(product.slug + ": status_reason must be 10-40 characters, got " + reason.length);
  }
  if (/\d/.test(reason)) fail(product.slug + ": status_reason must not contain numbers");
  if (INTERNAL.test(reason)) fail(product.slug + ": status_reason is not neutral: " + reason);
  if (!NEUTRAL.includes(reason)) fail(product.slug + ": status_reason must be one of the approved neutral phrases: " + reason);
  const route = "products/" + product.slug + "/index.html";
  if (!fs.existsSync(path.join(root, route))) fail(product.slug + ": paused product lost its route " + route);
}

// Nothing on a displayed page may offer a paused product.
const pages = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === ".github" || entry.name === "node_modules") continue;
    const rel = dir === "." ? entry.name : dir + "/" + entry.name;
    if (entry.isDirectory()) walk(rel);
    else if (entry.name.endsWith(".html")) pages.push(rel);
  }
};
walk(".");

const sitemap = read("sitemap.xml");

// A dormant page is not indexed, not in the sitemap and not reachable from any
// page. The owner asked to keep after-purchase/business/ untouched, so a link
// from a dormant page is reported as a warning, not a failure.
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isDormant = (page) => {
  const html = read(page);
  if (!/<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(html)) return false;
  const route = "/" + page.replace(/index\.html$/, "");
  if (sitemap.includes(route)) return false;
  return !pages.some((other) => other !== page && new RegExp('href="' + escape(route) + '"').test(read(other)));
};

for (const product of paused) {
  const own = "products/" + product.slug + "/index.html";
  const pattern = new RegExp('href="[^"]*products/' + product.slug + '/', "i");
  for (const page of pages) {
    if (page === own) continue;
    if (!pattern.test(read(page))) continue;
    if (isDormant(page)) warn(page + " (dormant) still references the paused product " + product.slug);
    else fail(page + " still offers the paused product " + product.slug);
  }
  if (sitemap.includes("/products/" + product.slug + "/")) fail("sitemap.xml lists the paused product " + product.slug);
}

if (errors.length) {
  console.error("FAIL " + errors.length + " paused-product checks");
  for (const error of errors) console.error(" - " + error);
  process.exit(1);
}
console.log("PASS " + paused.length + " paused products carry neutral reasons, keep their routes and are not offered anywhere");
for (const warning of warnings) console.log("WARN " + warning);
