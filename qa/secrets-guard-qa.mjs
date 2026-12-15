// Regression for the 2026-12-15 preview incident: a GET returns every secret with an
// empty value, and a PATCH replaces the whole env_vars map, so reading the settings and
// writing them back deletes the secrets. This test drives the real API shape against a
// local fake, so it runs without a token and without touching Cloudflare.
import http from "node:http";
import {spawn} from "node:child_process";
import path from "node:path";

const SECRETS = {SELLER_PASSPHRASE: "correct-horse-battery-staple", DOWNLOAD_SECRET: "sign-me-please"};
let state;
const requests = [];
const outputs = [];
let failures = 0;
let checks = 0;
const ok = (condition, label) => { checks += 1; if (!condition) { failures += 1; console.error("FAIL " + label); } };

const PROJECTS = {
  "digital-execution-store": {SELLER_PASSPHRASE: SECRETS.SELLER_PASSPHRASE, DOWNLOAD_SECRET: SECRETS.DOWNLOAD_SECRET},
  "one-secret": {SELLER_PASSPHRASE: SECRETS.SELLER_PASSPHRASE},
  "empty": {},
};

function freshState() {
  const projects = {};
  for (const [project, secrets] of Object.entries(PROJECTS)) {
    const envVars = {};
    for (const [name, value] of Object.entries(secrets)) envVars[name] = {type: "secret_text", value: "", stored: value};
    envVars.PLAIN_FLAG = {type: "plain_text", value: "on", stored: "on"};
    const preview = structuredClone(envVars);
    // "one-secret" holds its secret in production only, so a production delete loses nothing else.
    if (project === "one-secret") delete preview.SELLER_PASSPHRASE;
    projects[project] = {production: {env_vars: envVars}, preview: {env_vars: preview}};
  }
  return projects;
}

// What the real API does: a secret's value is never returned, and a write replaces the
// map wholesale, so a secret sent back with an empty value is stored empty (gone).
function applyWrite(project, incoming) {
  const next = {};
  for (const [environment, config] of Object.entries(incoming)) {
    const envVars = {};
    for (const [name, descriptor] of Object.entries(config.env_vars || {})) {
      if (descriptor.type === "secret_text") {
        const stored = String(descriptor.value || "") === "" ? null : String(descriptor.value);
        envVars[name] = {type: "secret_text", value: "", stored};
      } else {
        envVars[name] = {type: "plain_text", value: String(descriptor.value ?? ""), stored: String(descriptor.value ?? "")};
      }
    }
    next[environment] = {env_vars: envVars};
  }
  state[project] = next;
}

const server = http.createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => { body += chunk; });
  request.on("end", () => {
    requests.push({method: request.method, url: request.url, body});
    const match = request.url.match(/\/projects\/([^/?]+)/);
    const project = match ? decodeURIComponent(match[1]) : "digital-execution-store";
    if (request.method === "GET") {
      // Projects named shape-* answer the way a changed or broken API might.
      const shapes = {
        "shape-missing": {success: true, result: {name: project}},
        "shape-noenv": {success: true, result: {name: project, deployment_configs: {production: {}}}},
        "shape-notresult": {success: true},
        "shape-weird": {success: true, result: {name: project, deployment_configs: {production: {env_vars: {ODD: {type: "mystery", value: "x"}}}}}},
      };
      if (shapes[project]) {
        response.writeHead(200, {"content-type": "application/json"});
        response.end(JSON.stringify(shapes[project]));
        return;
      }
      if (project === "shape-html") {
        response.writeHead(200, {"content-type": "text/html"});
        response.end("<!doctype html><html><body>not json</body></html>");
        return;
      }
      response.writeHead(200, {"content-type": "application/json"});
      response.end(JSON.stringify({success: true, result: {name: project, deployment_configs: state[project]}}));
      return;
    }
    if (request.method === "PATCH") {
      applyWrite(project, JSON.parse(body || "{}").deployment_configs || {});
      response.writeHead(200, {"content-type": "application/json"});
      response.end(JSON.stringify({success: true, result: {name: project}}));
      return;
    }
    response.writeHead(405, {"content-type": "application/json"});
    response.end(JSON.stringify({success: false, errors: [{message: "method not allowed"}]}));
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

function run(args, {stdin = "", project = "digital-execution-store", base: baseOverride = base} = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/cloudflare-env.mjs", ...args, "--account", "acc", "--project", project], {
      cwd: process.cwd(),
      env: {...process.env, CF_API_BASE: baseOverride, CLOUDFLARE_API_TOKEN: "test-token"},
    });
    let stdout = "", stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => { const result = {code, stdout, stderr}; outputs.push(result); resolve(result); });
    if (stdin) child.stdin.end(stdin); else child.stdin.end();
  });
}

const patched = () => requests.filter((entry) => entry.method === "PATCH");
const secretValueLeaked = () => requests.some((entry) => Object.values(SECRETS).some((value) => entry.body.includes(value)));

// 1. The incident, reproduced: read the settings and write them straight back.
state = freshState();
const readBack = await (await fetch(`${base}/accounts/acc/pages/projects/digital-execution-store`, {headers: {authorization: "Bearer test-token"}})).json();
await fetch(`${base}/accounts/acc/pages/projects/digital-execution-store`, {
  method: "PATCH",
  headers: {"content-type": "application/json", authorization: "Bearer test-token"},
  body: JSON.stringify({deployment_configs: readBack.result.deployment_configs}),
});
const wipedByNaiveRoundTrip = ["SELLER_PASSPHRASE", "DOWNLOAD_SECRET"].filter((name) => state["digital-execution-store"].production.env_vars[name].stored === null);
ok(wipedByNaiveRoundTrip.length === 2, `the naive round trip wipes both secrets (wipe reproduced: ${wipedByNaiveRoundTrip.join(", ") || "none"})`);

// 2. status reports configuration without ever reading a value.
state = freshState();
requests.length = 0;
const status = await run(["status"]);
ok(status.code === 0, `status exits cleanly (got ${status.code})`);
ok(/production SELLER_PASSPHRASE secret configured/.test(status.stdout), "status reports the secret as configured");
ok(/production PLAIN_FLAG plain configured/.test(status.stdout), "status reports the plain variable as configured");
ok(!status.stdout.includes(SECRETS.SELLER_PASSPHRASE) && !status.stderr.includes(SECRETS.SELLER_PASSPHRASE), "status prints no secret value");
ok(!/\bcorrect-horse|\bsign-me|length|sha|hash/i.test(status.stdout), "status prints no value, length or fingerprint");

// 3. A write that would rewrite the map is refused, and nothing is sent.
requests.length = 0;
const guardedSet = await run(["set", "NEW_FLAG"], {stdin: "yes\n"});
ok(guardedSet.code === 4, `set is refused while secrets exist (exit ${guardedSet.code})`);
ok(/REFUSED/.test(guardedSet.stderr), "the refusal is explicit");
ok(/wrangler pages secret put/.test(guardedSet.stderr), "the refusal names the safe way to write a secret");
ok(patched().length === 0, "no PATCH was sent, so no secret could be lost");
ok(state["digital-execution-store"].production.env_vars.SELLER_PASSPHRASE.stored === SECRETS.SELLER_PASSPHRASE && state["digital-execution-store"].production.env_vars.DOWNLOAD_SECRET.stored === SECRETS.DOWNLOAD_SECRET, "both secrets are still stored after the refusal");

// 4. On a project with no secret, a plain write still works.
requests.length = 0;
const plainSet = await run(["set", "NEW_FLAG"], {stdin: "yes\n", project: "empty"});
ok(plainSet.code === 0, `a plain write on a secret-free project succeeds (exit ${plainSet.code})`);
ok(patched().length === 1 && patched()[0].body.includes("NEW_FLAG"), "the plain write reached the API");

// 5. Deletion is explicit: no --confirm, no write.
state = freshState();
requests.length = 0;
const unconfirmed = await run(["delete", "SELLER_PASSPHRASE"]);
ok(unconfirmed.code === 64 && /--confirm/.test(unconfirmed.stderr), "delete without --confirm is refused");
ok(patched().length === 0, "nothing was written without the explicit confirmation");

// 6. An explicit delete still cannot wipe a neighbour: refused while another secret exists.
state = freshState();
requests.length = 0;
const confirmed = await run(["delete", "SELLER_PASSPHRASE", "--confirm", "SELLER_PASSPHRASE"]);
ok(confirmed.code === 4, `an explicit delete is refused while another secret would be wiped (exit ${confirmed.code})`);
ok(/wrangler pages secret delete/.test(confirmed.stderr), "the refusal names the safe delete command");
ok(patched().length === 0, "no PATCH was sent for the refused delete");
ok(state["digital-execution-store"].production.env_vars.SELLER_PASSPHRASE?.stored === SECRETS.SELLER_PASSPHRASE && state["digital-execution-store"].production.env_vars.DOWNLOAD_SECRET?.stored === SECRETS.DOWNLOAD_SECRET, "both secrets survive the refused delete");

// 6b. On a project where it is the only secret, the explicit delete goes through.
requests.length = 0;
const soleDelete = await run(["delete", "SELLER_PASSPHRASE", "--confirm", "SELLER_PASSPHRASE"], {project: "one-secret"});
ok(soleDelete.code === 0, `a sole secret can be deleted explicitly (exit ${soleDelete.code})`);
ok(state["one-secret"].production.env_vars.SELLER_PASSPHRASE === undefined, "the named secret is gone");
ok(state["one-secret"].production.env_vars.PLAIN_FLAG?.value === "on", "the plain variable is untouched");

// 7. There is no read path at all.
requests.length = 0;
const reveal = await run(["set", "X", "--reveal", "SELLER_PASSPHRASE"], {stdin: "x\n"});
ok(reveal.code !== 0, `a reveal attempt is refused (exit ${reveal.code})`);
const unknown = await run(["reveal", "SELLER_PASSPHRASE"]);
ok(unknown.code !== 0 && !unknown.stdout.includes(SECRETS.SELLER_PASSPHRASE), "there is no command that reveals a value");
ok(!secretValueLeaked(), "no request body ever carried a secret value");

// 8. Fail closed: an answer this tool cannot read is never a green light to write.
state = freshState();
for (const project of ["shape-missing", "shape-noenv", "shape-notresult", "shape-html", "shape-weird"]) {
  requests.length = 0;
  const result = await run(["set", "NEW_FLAG"], {stdin: "yes\n", project});
  ok(result.code !== 0, `${project}: an unknown answer stops the write (exit ${result.code})`);
  ok(/REFUSED/.test(result.stderr), `${project}: the stop is reported as a refusal`);
  ok(patched().length === 0, `${project}: nothing was written`);
  ok(!/at .*\.mjs:\d+/.test(result.stderr), `${project}: no stack trace leaks internals`);
}

// 9. A network that is not there is a refusal, not a write.
const closed = http.createServer(() => {});
await new Promise((resolve) => closed.listen(0, "127.0.0.1", resolve));
const deadBase = `http://127.0.0.1:${closed.address().port}`;
await new Promise((resolve) => closed.close(resolve));
requests.length = 0;
const offline = await run(["set", "NEW_FLAG"], {stdin: "yes\n", base: deadBase});
ok(offline.code !== 0 && /REFUSED|ERROR/.test(offline.stderr), `an unreachable API stops the write (exit ${offline.code})`);
ok(patched().length === 0, "nothing was written while the API was unreachable");

// 10. An option the tool does not know is refused, not ignored.
requests.length = 0;
const unknownFlag = await run(["set", "NEW_FLAG", "--dump"], {stdin: "yes\n"});
ok(unknownFlag.code !== 0, `an unknown option is refused (exit ${unknownFlag.code})`);
ok(patched().length === 0, "an unknown option writes nothing");

// 11. Nothing that left the tool ever carried a secret value.
const everything = outputs.map((entry) => entry.stdout + entry.stderr).join("\n");
ok(!Object.values(SECRETS).some((value) => everything.includes(value)), "no run printed a secret value");
ok(!/\b(correct-horse|sign-me-please)\b/.test(everything), "no run printed any part of a secret value");
const source = (await import("node:fs")).readFileSync(path.join(process.cwd(), "scripts/cloudflare-env.mjs"), "utf8");
const printingLines = source.split("\n").filter((line) => /console\.(log|error)/.test(line));
ok(printingLines.every((line) => !/descriptor\.value|\.stored|JSON\.stringify\(envVars|String\(value\)/.test(line)), "no log line in the tool prints a value");

server.close();
if (failures) {
  console.error(`FAIL ${failures} of ${checks} secret-guard checks`);
  process.exit(1);
}
console.log(`PASS ${checks} secret-guard checks: the naive read-then-write wipes the secrets, the guard refuses every write that would, status reports configuration without a value, and a delete happens only when it is named explicitly`);
