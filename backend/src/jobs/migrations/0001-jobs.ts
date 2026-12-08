import type { Migration } from '../../core/database/migrations/migration-runner';

export const jobsMigration: Migration = {
  version: '0001',
  name: 'jobs',
  async up(db) {
    if (!(await db.listCollections({ name: 'jobs' }, { nameOnly: true }).hasNext())) {
      await db.createCollection('jobs');
    }
    const jobs = db.collection('jobs');
    await jobs.createIndex({ dedupeKey: 1 }, { unique: true, name: 'dedupeKey_unique' });
    await jobs.createIndex({ status: 1, runAt: 1 }, { name: 'claim' });
    await jobs.createIndex({ status: 1, leaseExpiresAt: 1 }, { name: 'lease_expiry' });
  },
  async down(db) {
    await db.dropCollection('jobs');
  },
};
