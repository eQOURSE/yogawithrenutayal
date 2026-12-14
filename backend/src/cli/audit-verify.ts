import { loadConfig } from '../core/config/config.schema';
import { loadLocalEnvFile } from '../core/config/load-local-env';
import { createMongoClient } from '../core/database/mongo-client';
import { computeHash } from '../modules/audit/audit-hash';

async function main(): Promise<number> {
  loadLocalEnvFile();
  const config = loadConfig(process.env);
  const client = createMongoClient(config, 'yoga-audit-verify');
  try {
    const db = client.db(config.MONGODB_DB);
    const events = db.collection<Record<string, unknown>>('audit_events').find().sort({ seq: 1 });
    let expected = 1;
    let previous = '0'.repeat(64);
    let count = 0;
    for await (const event of events) {
      const seq = typeof event.seq === 'number' ? event.seq : -1;
      const prevHash = typeof event.prevHash === 'string' ? event.prevHash : '';
      const hash = typeof event.hash === 'string' ? event.hash : '';
      if (seq !== expected) return broken(seq, 'sequence gap');
      if (prevHash !== previous) return broken(seq, 'previous hash mismatch');
      const { hash: _hash, ...withoutHash } = event;
      if (computeHash(withoutHash) !== hash) return broken(seq, 'hash mismatch');
      previous = hash;
      expected += 1;
      count += 1;
    }
    const head = await db
      .collection<{ _id: string; seq: number; hash: string }>('audit_chain')
      .findOne({ _id: 'head' });
    if (!head || head.seq !== count || head.hash !== previous) return broken(count || 1, 'head mismatch');
    process.stdout.write(`OK: ${count} events verified\n`);
    return 0;
  } finally {
    await client.close();
  }
}
function broken(seq: number, reason: string): 1 {
  process.stdout.write(`BROKEN at seq ${seq}: ${reason}\n`);
  return 1;
}
main().then(
  (code) => {
    process.exitCode = code;
  },
  () => {
    process.exitCode = 1;
  },
);
