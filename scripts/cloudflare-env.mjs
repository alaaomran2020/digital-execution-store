#!/usr/bin/env node
// Safe access to a Pages project's environment variables.
//
// The Pages API returns a secret's value as an empty string and a PATCH replaces the
// whole env_vars map, so a read-then-write round trip silently deletes every secret
// (the 2026-12-15 preview incident). This tool therefore never reads a secret value
// and never rewrites a map that holds one: secrets are written with
// `wrangler pages secret put`, and this tool refuses anything else.
//
//   node scripts/cloudflare-env.mjs status  [--project P] [--account A]
//   node scripts/cloudflare-env.mjs set KEY [--project P]      (value on stdin)
//   node scripts/cloudflare-env.mjs delete KEY --confirm KEY   (explicit, one key)
//
// CLOUDFLARE_API_TOKEN is read from the environment and never printed.
// CF_API_BASE points the client at another base URL (used by the regression test).

const API_BASE = (process.env.CF_API_BASE || "https://api.cloudflare.com/client/v4").replace(/\/$/, "");
const TOKEN = process.env.CLOUDFLARE_API_TOKEN || "";
const SECRET_TYPES = new Set(["secret_text"]);
const PLAIN_TYPES = new Set(["plain_text"]);
const KNOWN_TYPES = new Set([...SECRET_TYPES, ...PLAIN_TYPES]);
const ALLOWED_FLAGS = {
  status: new Set(["account", "project", "help"]),
  set: new Set(["account", "project", "environment", "help"]),
  delete: new Set(["account", "project", "environment", "confirm", "help"]),
};
// Anything we were handed that must never reach a log, an error message or a report.
const sensitive = [];
const redact = (text) => sensitive.reduce((current, secret) => (secret ? current.split(secret).join("[redacted]") : current), String(text));

class Refused extends Error {
  constructor(message, code = 2) { super(message); this.code = code; }
}

function parseArgs(argv) {
  const args = {_: []};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) { args._.push(token); continue; }
    const key = token.slice(2);
    if (key === "help") { args.help = true; continue; }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) throw new Refused(`--${key} needs a value`, 64);
    args[key] = next;
    i += 1;
  }
  return args;
}

function requireValue(args, name) {
  const value = args[name] ?? process.env[name.toUpperCase().replace(/-/g, "_")];
  if (!value) throw new Refused(`missing --${name} (or its environment variable)`, 64);
  return value;
}

async function api(method, path, body) {
  if (!TOKEN) throw new Refused("CLOUDFLARE_API_TOKEN is not set", 64);
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {"content-type": "application/json", authorization: `Bearer ${TOKEN}`},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  let readable = true;
  try { payload = text ? JSON.parse(text) : null; } catch { readable = false; }
  // An unreadable body is an unknown state, and an unknown state never gets to write.
  if (!readable) {
    throw new Refused(`${method} ${path} answered with a body this tool cannot read (HTTP ${response.status}); nothing was written`, 3);
  }
  if (!response.ok || payload?.success !== true) {
    const reason = (Array.isArray(payload?.errors) ? payload.errors.map((error) => String(error?.message ?? "")).join("; ") : "") || `HTTP ${response.status}`;
    throw new Refused(`${method} ${path} failed: ${reason.slice(0, 200)}; nothing was written`, 3);
  }
  if (!payload.result || typeof payload.result !== "object" || Array.isArray(payload.result)) {
    throw new Refused(`${method} ${path} answered without a result this tool understands; nothing was written`, 4);
  }
  return payload;
}

function projectPath(args) {
  const account = requireValue(args, "account");
  const project = requireValue(args, "project");
  return `/accounts/${encodeURIComponent(account)}/pages/projects/${encodeURIComponent(project)}`;
}

// The configuration the API hands back: a map of variable name to a descriptor whose
// value is never usable for a secret. We keep the descriptor, never the value.
async function readEnvVars(args) {
  const payload = await api("GET", projectPath(args));
  const configs = payload.result.deployment_configs;
  if (!configs || typeof configs !== "object" || Array.isArray(configs)) {
    throw new Refused("the project answered without deployment_configs, so what is configured is unknown; refusing to guess, nothing was written", 4);
  }
  const envVars = {};
  for (const [environment, config] of Object.entries(configs)) {
    const vars = config?.env_vars;
    // A missing map is not "nothing configured": it is a shape this tool does not know,
    // and guessing there is how a secret gets wiped.
    if (vars === null || vars === undefined || typeof vars !== "object" || Array.isArray(vars)) {
      throw new Refused(`the ${environment} environment answered without a readable env_vars map; refusing to guess, nothing was written`, 4);
    }
    for (const [name, descriptor] of Object.entries(vars)) {
      if (!descriptor || typeof descriptor !== "object" || Array.isArray(descriptor)) {
        throw new Refused(`the variable ${environment}/${name} answered in a shape this tool does not understand; nothing was written`, 4);
      }
      if (!KNOWN_TYPES.has(String(descriptor.type))) {
        throw new Refused(`the variable ${environment}/${name} has a type this tool does not know (${String(descriptor.type)}); refusing to treat it as safe, nothing was written`, 4);
      }
    }
    envVars[environment] = {...vars};
  }
  return envVars;
}

const isSecret = (descriptor) => SECRET_TYPES.has(String(descriptor?.type || ""));

// A secret that exists is configured, whatever the API returns for its value: the value
// is simply never returned. A plain variable is configured when it carries a value.
function isConfigured(descriptor) {
  if (!descriptor) return false;
  if (isSecret(descriptor)) return true;
  return String(descriptor.value ?? "") !== "";
}

function describe(envVars) {
  const rows = [];
  for (const [environment, vars] of Object.entries(envVars)) {
    for (const [name, descriptor] of Object.entries(vars)) {
      rows.push({
        environment,
        name,
        type: isSecret(descriptor) ? "secret" : "plain",
        configured: isConfigured(descriptor),
      });
    }
  }
  return rows;
}

function secretsIn(envVars) {
  const found = [];
  for (const [environment, vars] of Object.entries(envVars)) {
    for (const [name, descriptor] of Object.entries(vars)) {
      if (isSecret(descriptor) && isConfigured(descriptor)) found.push(`${environment}/${name}`);
    }
  }
  return found;
}

// The guard the incident needed: no write may drop a variable that exists now unless the
// operator named exactly that variable for deletion.
function assertKeepsEverything(before, after, allowedDeletions = []) {
  const allowed = new Set(allowedDeletions);
  const lost = [];
  for (const [environment, vars] of Object.entries(before)) {
    for (const [name, descriptor] of Object.entries(vars)) {
      if (!isConfigured(descriptor)) continue;
      if (allowed.has(name)) continue;
      const kept = after[environment]?.[name];
      if (!kept || !isConfigured(kept)) lost.push(`${environment}/${name}`);
    }
  }
  if (lost.length) {
    throw new Refused(
      `refusing the write: it would remove ${lost.join(", ")}. ` +
      "The API never returns a secret's value, so it cannot be written back; set secrets with " +
      "`wrangler pages secret put NAME --project PROJECT` and delete one with " +
      "`node scripts/cloudflare-env.mjs delete NAME --confirm NAME`.",
      4,
    );
  }
}

async function commandStatus(args) {
  const envVars = await readEnvVars(args);
  for (const row of describe(envVars)) {
    console.log(`${row.environment} ${row.name} ${row.type} ${row.configured ? "configured" : "missing"}`);
  }
  const secrets = secretsIn(envVars);
  console.log(`${secrets.length} secret${secrets.length === 1 ? "" : "s"} configured; values are never read or printed`);
}

async function commandSet(args) {
  const name = args._[1];
  if (!name) throw new Refused("set needs a variable name", 64);
  if (args.reveal || args.show || args.print) throw new Refused("this tool never reveals a value", 4);
  const value = await new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolve(data.replace(/\n$/, "")));
  });
  if (!value) throw new Refused("no value on stdin", 64);
  sensitive.push(value);

  const before = await readEnvVars(args);
  const secrets = secretsIn(before);
  if (secrets.length) {
    throw new Refused(
      `refusing to write ${name}: this project already holds ${secrets.length} secret(s) and a PATCH ` +
      "replaces the whole env_vars map, so writing here would delete them. " +
      `Use \`wrangler pages secret put ${name} --project ${args.project ?? "PROJECT"}\` for secrets, ` +
      "or run this command on a project that holds none.",
      4,
    );
  }

  const environment = args.environment || "production";
  const after = {...before};
  after[environment] = {...(after[environment] || {}), [name]: {type: "plain_text", value}};
  assertKeepsEverything(before, after);
  await api("PATCH", projectPath(args), {deployment_configs: {[environment]: {env_vars: after[environment]}}});
  console.log(`${environment} ${name} plain configured`);
}

async function commandDelete(args) {
  const name = args._[1];
  if (!name) throw new Refused("delete needs a variable name", 64);
  if (args.confirm !== name) {
    throw new Refused(`deleting ${name} is explicit: pass --confirm ${name}`, 64);
  }
  const before = await readEnvVars(args);
  const environment = args.environment || "production";
  if (!before[environment]?.[name]) throw new Refused(`${environment} ${name} does not exist`, 4);

  // A PATCH cannot delete one secret without wiping the rest: the values are never
  // returned, so they cannot be sent back. wrangler deletes a single secret safely.
  const others = secretsIn(before).filter((entry) => entry !== `${environment}/${name}`);
  if (others.length) {
    throw new Refused(
      `refusing to delete ${name} through the API: ${others.join(", ")} would be wiped with it, ` +
      `because a PATCH rewrites the whole map and the API never returns a secret's value. ` +
      `Delete it with \`wrangler pages secret delete ${name} --project ${args.project ?? "PROJECT"}\`.`,
      4,
    );
  }
  const after = {...before, [environment]: {...before[environment]}};
  delete after[environment][name];
  assertKeepsEverything(before, after, [name]);
  await api("PATCH", projectPath(args), {deployment_configs: {[environment]: {env_vars: after[environment]}}});
  console.log(`${environment} ${name} deleted`);
}

const COMMANDS = {status: commandStatus, set: commandSet, delete: commandDelete};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];
  if (!command || args.help) {
    console.log("usage: cloudflare-env.mjs <status|set|delete> [args]  (see the header of this file)");
    return;
  }
  const run = COMMANDS[command];
  if (!run) throw new Refused(`unknown command ${command}`, 64);
  const allowed = ALLOWED_FLAGS[command];
  for (const flag of Object.keys(args)) {
    if (flag === "_" || allowed.has(flag)) continue;
    if (["reveal", "show", "print", "dump", "values", "debug"].includes(flag)) {
      throw new Refused(`this tool never reveals a value, so --${flag} is refused`, 4);
    }
    throw new Refused(`unknown option --${flag} for ${command}; refusing to guess what it means`, 64);
  }
  await run(args);
}

main().catch((error) => {
  if (error instanceof Refused) {
    console.error(redact(`REFUSED ${error.message}`));
    process.exit(error.code);
  }
  console.error(redact(`ERROR ${error.message}`));
  process.exit(1);
});
