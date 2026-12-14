// Backup and restore for the store's KV state, as a pair of plain functions plus a CLI.
//
//   node qa/kv-backup.mjs --from-json backup.json --summary
//
// A real deployment's backup is `wrangler kv key list` + `wrangler kv key get` for the
// ORDERS namespace, written to one JSON file; the restore is the same in reverse. Those
// commands need the owner's Cloudflare credentials, which he has refused to hand over,
// so this file carries the format and the functions, and qa/backup-restore-qa.mjs
// proves the round trip against an in-memory store.
//
// What a backup must contain to be a real one: every order, every account, every
// session, every delivery token, every counter, and the file index. Binary package
// bytes are listed by key and size, not copied: they are in the same namespace but
// they are megabytes, and a backup that silently drops them is worse than one that
// says it did not take them.
import fs from 'node:fs';

export const BINARY_PREFIXES = ['products/', 'files:index:'];
export const isBinaryKey = (key) => BINARY_PREFIXES.some((prefix) => key.startsWith(prefix)) && !key.startsWith('files:index:');

export async function backupStore(store) {
  const {keys} = await store.list({prefix: ''});
  const records = [];
  const skipped = [];
  for (const {name} of keys) {
    const value = await store.get(name);
    if (value === null || value === undefined) continue;
    if (isBinaryKey(name)) {
      skipped.push({key: name, bytes: typeof value === 'object' && value.byteLength ? value.byteLength : null});
      continue;
    }
    records.push({key: name, value: typeof value === 'string' ? value : JSON.stringify(value)});
  }
  return {
    format: 'digital-execution-kv-backup',
    version: 1,
    takenAt: new Date().toISOString(),
    counts: {keys: keys.length, records: records.length, skippedBinary: skipped.length},
    records,
    skipped,
  };
}

export async function restoreStore(store, backup) {
  if (backup?.format !== 'digital-execution-kv-backup') throw new Error('not a backup of this store');
  const before = (await store.list({prefix: ''})).keys.length;
  let written = 0;
  for (const {key, value} of backup.records) {
    await store.put(key, value);
    written += 1;
  }
  const after = (await store.list({prefix: ''})).keys.length;
  return {written, keysBefore: before, keysAfter: after, skippedBinary: backup.counts?.skippedBinary ?? 0};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const file = args[args.indexOf('--from-json') + 1];
  if (!file) {
    console.log('usage: node qa/kv-backup.mjs --from-json <backup.json> [--summary]');
    console.log('a real backup is taken with: wrangler kv key list --namespace-id <ORDERS> then kv key get for each key');
    process.exit(0);
  }
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  console.log(`format ${backup.format} v${backup.version}, taken ${backup.takenAt}`);
  console.log(`records ${backup.records.length}, binary keys not copied ${backup.counts?.skippedBinary ?? 0}`);
  const byPrefix = {};
  for (const {key} of backup.records) {
    const prefix = key.includes(':') ? key.split(':')[0] : key.split('/')[0];
    byPrefix[prefix] = (byPrefix[prefix] || 0) + 1;
  }
  for (const [prefix, count] of Object.entries(byPrefix).sort((a, b) => b[1] - a[1])) console.log(`  ${prefix}: ${count}`);
}
