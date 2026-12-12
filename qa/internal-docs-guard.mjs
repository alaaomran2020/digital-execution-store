// Guard: internal material must never sit in the published site root.
// GitHub Pages serves every file in the published branch root, dotfiles included
// (the live site answers 200 for /AGENTS.md and /.nojekyll). The one path the live
// site answers with GitHub's own 404 is the .github directory, so internal docs
// live there.
// Interim state: the QA scripts stay in /qa because the GitHub workflows call them
// from there and the push token cannot edit workflow files yet. When they move to
// .github/qa, move this guard with them and update the workflows in the same commit.
import fs from "node:fs";
import assert from "node:assert/strict";

const internalDirs = ["docs", "seo", "operations", "analytics", "growth"];
let checks = 0;

for (const dir of internalDirs) {
  assert.ok(!fs.existsSync(dir), `internal directory must not exist in the published root: ${dir}/`);
  checks++;
  assert.ok(fs.existsSync(`.github/internal/${dir}`), `internal docs missing: .github/internal/${dir}`);
  checks++;
}

for (const file of ["store-qa.mjs", "storefront-paused-qa.mjs", "premium-site-qa.mjs", "site-sections-qa.mjs", "free-resources-qa.mjs"]) {
  assert.ok(fs.existsSync(`qa/${file}`), `QA script missing: qa/${file}`);
  checks++;
}

const robots = fs.readFileSync("robots.txt", "utf8");
for (const dir of [...internalDirs, "qa"]) {
  assert.ok(robots.includes(`Disallow: /${dir}/`), `robots.txt must keep /${dir}/ disallowed`);
  checks++;
}

const sitemap = fs.readFileSync("sitemap.xml", "utf8");
for (const dir of internalDirs) {
  assert.ok(!sitemap.includes(`/${dir}/`), `sitemap must not list internal path /${dir}/`);
  checks++;
}

console.log(`PASS ${checks} internal-docs publishing checks`);
