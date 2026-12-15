import { loadConfig } from '../core/config/config.schema';
import { loadLocalEnvFile } from '../core/config/load-local-env';
import { createMongoClient } from '../core/database/mongo-client';
import { computeHash } from '../modules/audit/audit-hash';

export async function verifyAuditChain(db: import('mongodb').Db): Promise<{ code: 0 | 1; output: string }> {
  const events = db.collection<Record<string, unknown>>('audit_events').find().sort({ seq: 1 });
  let expected = 1;
  let previous = '0'.repeat(64);
  let count = 0;
  for await (const event of events) {
    const seq = typeof event.seq === 'number' ? event.seq : -1;
    const prevHash = typeof event.prevHash === 'string' ? event.prevHash : '';
    const hash = typeof event.hash === 'string' ? event.hash : '';
    if (seq !== expected) return { code: 1, output: `BROKEN at seq ${seq}: sequence gap\n` };
    if (prevHash !== previous) return { code: 1, output: `BROKEN at seq ${seq}: previous hash mismatch\n` };
    const { _id: _id, hash: _hash, ...withoutHash } = event;
    if (computeHash(withoutHash) !== hash)
      return { code: 1, output: `BROKEN at seq ${seq}: hash mismatch\n` };
    previous = hash;
    expected += 1;
    count += 1;
  }
  const head = await db
    .collection<{ _id: string; seq: number; hash: string }>('audit_chain')
    .findOne({ _id: 'head' });
  if (!head || head.seq !== count || head.hash !== previous)
    return { code: 1, output: `BROKEN at seq ${count || 1}: head mismatch\n` };
  return { code: 0, output: `OK: ${count} events verified\n` };
}

async function main(): Promise<number> {
  loadLocalEnvFile();
  const config = loadConfig(process.env);
  const client = createMongoClient(config, 'yoga-audit-verify');
  try {
    const result = await verifyAuditChain(client.db(config.MONGODB_DB));
    process.stdout.write(result.output);
    return result.code;
  } finally {
    await client.close();
  }
}
if (require.main === module) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.exitCode = 1;
    },
  );
}
