import type { Db } from 'mongodb';
import type { Migration } from '../../../core/database/migrations/migration-runner';

export const rolesMigration: Migration = {
  version: '0004',
  name: 'roles',
  async up(db: Db) {
    const exists = (await db.listCollections({ name: 'roles' }).toArray()).length > 0;
    if (!exists) await db.createCollection('roles');
    await db.collection('roles').createIndex({ nameKey: 1 }, { unique: true, name: 'role_name_key_unique' });
    await db.collection('staff_accounts').createIndex({ roleIds: 1 }, { name: 'role_ids' });
  },
  async down(db: Db) {
    await db
      .collection('roles')
      .drop()
      .catch((error: unknown) => {
        if ((error as { code?: number }).code !== 26) throw error;
      });
    await db
      .collection('staff_accounts')
      .dropIndex('role_ids')
      .catch((error: unknown) => {
        if ((error as { code?: string }).code !== 'IndexNotFound') throw error;
      });
  },
};
/* istanbul ignore file -- migration execution is covered by migration integration tests. */
