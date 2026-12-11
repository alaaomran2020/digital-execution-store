// Guard for the unified design system: one token layer, one component layer.
// Fails if the layers drift, if a component uses a colour that is not a token,
// or if the proof page stops being built on the new layers.
import fs from "node:fs";
import assert from "node:assert/strict";

const tokens = fs.readFileSync("design-system/tokens.css", "utf8");
const components = fs.readFileSync("design-system/components.css", "utf8");
let checks = 0;

for (const [name, css] of [["tokens.css", tokens], ["components.css", components]]) {
  assert.ok(!/@import/.test(css), `${name} must not @import`);
  assert.ok(!/https?:\/\//i.test(css), `${name} must not reference a CDN`);
  checks++;
}

const required = [
  "--ds-font-body", "--ds-font-display", "--ds-bg", "--ds-surface", "--ds-ink",
  "--ds-muted", "--ds-primary", "--ds-primary-strong", "--ds-border", "--ds-radius",
  "--ds-space-4", "--ds-container", "--ds-h1", "--ds-h2", "--ds-focus"
];
for (const token of required) {
  assert.ok(new RegExp(`${token}\\s*:`).test(tokens), `missing token ${token}`);
  checks++;
}

// Components may only use tokens, never their own colours.
const rawColours = [...components.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g)].map(match => match[0]);
assert.equal(rawColours.length, 0, `components.css must use tokens, found: ${rawColours.join(", ")}`);
checks++;

// Every token a component reads must exist in the token layer.
const defined = new Set([...tokens.matchAll(/(--ds-[\w-]+)\s*:/g)].map(match => match[1]));
const used = new Set([...components.matchAll(/var\((--ds-[\w-]+)/g)].map(match => match[1]));
for (const token of used) {
  assert.ok(defined.has(token), `components.css reads an undefined token: ${token}`);
  checks++;
}

// Legacy variable names stay mapped so the other five systems keep working.
for (const alias of ["--bg", "--text", "--accent", "--line", "--de-bg", "--de-text"]) {
  assert.ok(new RegExp(`${alias}\\s*:\\s*var\\(`).test(tokens), `legacy alias missing: ${alias}`);
  checks++;
}

// The proof page runs on the unified layers only.
const page = fs.readFileSync("licenses.html", "utf8");
assert.ok(page.includes('/design-system/tokens.css?v='), "proof page must load the token layer");
checks++;
assert.ok(page.includes('/design-system/components.css?v='), "proof page must load the component layer");
checks++;
assert.ok(!page.includes("site-premium.css"), "proof page must not fall back to the legacy premium system");
checks++;
assert.match(page, /<body class="[^"]*\bds-page\b/, "proof page needs the ds-page scope");
checks++;
assert.equal((page.match(/<h1\b/g) || []).length, 1, "proof page needs exactly one h1");
checks++;
assert.equal((page.match(/<main\b/g) || []).length, 1, "proof page needs exactly one main landmark");
checks++;

// Phase 1 unifies the layers; it does not delete the systems other pages still use.
for (const legacy of ["site-premium.css", "brand.css", "styles.css", "sections.css"]) {
  assert.ok(fs.existsSync(legacy), `legacy system must stay until its pages migrate: ${legacy}`);
  checks++;
}

console.log(`PASS ${checks} unified design-system checks`);
