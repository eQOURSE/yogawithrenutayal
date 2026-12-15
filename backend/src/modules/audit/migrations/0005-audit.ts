import type { Db } from 'mongodb';
import type { Migration } from '../../../core/database/migrations/migration-runner';

const GENESIS = '0'.repeat(64);
export const auditMigration: Migration = {
  version: '0005',
  name: 'audit',
  async up(db: Db) {
    for (const name of ['audit_events', 'audit_chain']) {
      if ((await db.listCollections({ name }).toArray()).length === 0) await db.createCollection(name);
    }
    await db.collection('audit_events').createIndex({ seq: 1 }, { unique: true, name: 'audit_seq_unique' });
    await db.collection('audit_events').createIndex({ action: 1, seq: -1 }, { name: 'audit_action_seq' });
    await db
      .collection('audit_events')
      .createIndex({ 'actor.staffId': 1, seq: -1 }, { name: 'audit_actor_seq' });
    await db
      .collection('audit_events')
      .createIndex({ 'target.type': 1, 'target.id': 1, seq: -1 }, { name: 'audit_target_seq' });
    await db
      .collection<{ _id: string; seq: number; hash: string }>('audit_chain')
      .updateOne({ _id: 'head' }, { $setOnInsert: { seq: 0, hash: GENESIS } }, { upsert: true });
  },
  async down(db: Db) {
    for (const name of ['audit_events', 'audit_chain'])
      await db
        .collection(name)
        .drop()
        .catch((e: unknown) => {
          if ((e as { code?: number }).code !== 26) throw e;
        });
  },
};
