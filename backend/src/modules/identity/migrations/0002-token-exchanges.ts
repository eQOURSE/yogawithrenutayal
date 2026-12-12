import type { Migration } from '../../../core/database/migrations/migration-runner';

export const tokenExchangesMigration: Migration = {
  version: '0002',
  name: 'token-exchanges',
  async up(db) {
    if (!(await db.listCollections({ name: 'token_exchanges' }, { nameOnly: true }).hasNext())) {
      await db.createCollection('token_exchanges');
    }
    await db
      .collection('token_exchanges')
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'expires_ttl' });
  },
  async down(db) {
    await db.dropCollection('token_exchanges');
  },
};
