import type { Migration } from '../../../core/database/migrations/migration-runner';
import { premiereCollections } from '../premiere.repository';

export const premieresMigration: Migration = {
  version: '0011',
  name: 'premieres',
  async up(db) {
    const { days, revisions, fallback, picks } = premiereCollections;
    for (const name of [revisions, fallback]) {
      if (!(await db.listCollections({ name }, { nameOnly: true }).hasNext()))
        await db.createCollection(name);
    }
    await db.collection(days).createIndexes([
      {
        key: { istDay: 1 },
        name: 'scheduled_day_unique',
        unique: true,
        partialFilterExpression: { status: 'scheduled' },
      },
      { key: { mediaId: 1, status: 1, istDay: 1 } },
      { key: { istDay: 1 } },
    ]);
    await db.collection(picks).createIndex({ istDay: 1 }, { unique: true });
  },
  async down(db) {
    for (const name of Object.values(premiereCollections)) await db.dropCollection(name);
  },
};
