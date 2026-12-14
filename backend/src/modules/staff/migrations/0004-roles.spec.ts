import { rolesMigration } from './0004-roles';
import { openTestDatabase } from '../../../../test/support/mongo';

describe('roles migration (FR-109)', () => {
  it('registers the 0004 roles migration', () => {
    expect(rolesMigration.version).toBe('0004');
  });

  it('creates the role and staff roleIds indexes and reverses them (FR-109)', async () => {
    const database = await openTestDatabase('roles-migration');
    try {
      await database.db.createCollection('staff_accounts');
      await rolesMigration.up(database.db);
      await rolesMigration.up(database.db);
      expect((await database.db.collection('roles').indexes()).map((index) => index.name)).toContain(
        'role_name_key_unique',
      );
      expect((await database.db.collection('staff_accounts').indexes()).map((index) => index.name)).toContain(
        'role_ids',
      );
      await rolesMigration.down(database.db);
    } finally {
      await database.drop();
    }
  });
});
